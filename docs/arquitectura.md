# Arquitectura

Este documento explica **qué se construye** y, sobre todo, **por qué se eligió cada pieza** y qué alternativa se dejó de lado. Ninguna alternativa es «mala»: cada una es la respuesta correcta a otra pregunta.

## Diagrama

```mermaid
flowchart TB
    U([Asistente<br/>navegador])

    subgraph edge["Borde"]
        CF[CloudFront<br/>HTTPS · caché · PriceClass_100]
    end

    subgraph front["Frontend"]
        S3[(S3 privado<br/>Block Public Access)]
    end

    subgraph back["Backend"]
        API[API Gateway HTTP API<br/>CORS · throttling]
        L[Lambda questions-api<br/>Node.js 26 · arm64]
    end

    subgraph data["Datos"]
        DB[(DynamoDB questions<br/>on-demand)]
    end

    subgraph obs["Observabilidad"]
        CW[CloudWatch Logs<br/>JSON · 7 días]
        XR[X-Ray<br/>trazas]
    end

    subgraph ops["Operación"]
        B[AWS Budgets<br/>alerta 80 % y 100 %]
        GH[GitHub Actions]
        R[Rol IAM de deploy<br/>OIDC · solo rama main]
    end

    U -->|1. carga el sitio| CF
    CF -->|OAC, firma SigV4| S3
    U -->|2. fetch JSON| API
    API -->|invoca| L
    L -->|Scan · PutItem · UpdateItem| DB
    L -.-> CW
    L -.-> XR
    GH -->|token OIDC| R
    R -.->|actualiza código| L
    R -.->|sube archivos| S3
    R -.->|invalida caché| CF
```

### Recorrido de una solicitud

1. El navegador pide el sitio a **CloudFront**. Si el archivo no está en caché, CloudFront lo lee del **bucket S3 privado** firmando la solicitud con OAC.
2. El JavaScript del sitio llama al **HTTP API** cada 5 segundos (`GET /questions`) y cuando alguien publica o vota.
3. API Gateway valida CORS y throttling e invoca la **Lambda**.
4. La Lambda valida los datos, lee o escribe en **DynamoDB** y responde JSON.
5. Cada invocación deja **logs en JSON** en CloudWatch y una **traza** en X-Ray.

## Decisiones

### Frontend: S3 privado + CloudFront con OAC

Un frontend en React compilado son archivos estáticos. No hace falta un servidor para entregarlos.

- **S3** guarda los archivos por centavos. El bucket es **privado**: Block Public Access activado.
- **CloudFront** da HTTPS, compresión y caché en ubicaciones cercanas al usuario.
- **OAC** (Origin Access Control) hace que solo *esta* distribución pueda leer el bucket.

**Alternativa descartada: AWS Amplify Hosting.** Amplify hace esto mismo (S3 + CloudFront por debajo) más el pipeline, con un par de clics. Para un proyecto real es una opción excelente y más rápida. Se descartó **porque esconde las piezas**: el objetivo del webinar es que veas el bucket, la distribución y la política que los conecta. Después de construirlo a mano, entenderás qué hace Amplify por ti.

**Otra alternativa descartada: «static website hosting» de S3 con bucket público.** Obliga a hacer público el bucket, no tiene HTTPS propio y hoy AWS bloquea el acceso público por defecto. OAC es la práctica recomendada.

### Backend: Lambda + API Gateway HTTP API

El backend atiende solicitudes cortas (leer una lista, guardar una pregunta, sumar un voto) y el tráfico es irregular: mucho durante el webinar, nada el resto del mes.

- **Lambda** se paga por invocación y por milisegundo. Sin tráfico, no cuesta. Escala sola.
- **HTTP API** es la versión más simple y económica de API Gateway: rutas, CORS y throttling, sin configurar servidores.
- **Una sola función** con un router pequeño: menos piezas que explicar, un solo deploy.
- **Moderación sin permisos nuevos:** marcar una pregunta como respondida es un `UpdateItem`, que el rol ya tenía. La lista se ordena con las pendientes primero.

**Alternativa descartada: contenedores en ECS con Fargate.** Fargate es la respuesta cuando ya tienes una app en contenedor, procesos largos, WebSockets o necesitas control del runtime. Pero requiere una VPC, un balanceador de carga (ALB) y tareas encendidas las 24 horas: hay un costo fijo mensual aunque nadie use la app, y bastantes más conceptos que enseñar. Para tres endpoints es demasiado.

**Alternativa descartada: una instancia EC2.** Es el modelo más conocido (un servidor con Node.js), pero todo queda a tu cargo: parches del sistema operativo, certificados, reinicios, escalado, y un solo punto de falla. Además se paga por hora encendida. EC2 tiene sentido cuando necesitas control total de la máquina; aquí no.

**Otra alternativa descartada: API Gateway REST API.** Tiene más funciones (API keys, planes de uso, validación de modelos, integración con WAF), pero es más cara y más compleja. HTTP API cubre lo que esta app necesita.

### Base de datos: DynamoDB on-demand

Los datos son simples: ítems independientes que se leen por `id` y se listan por tipo. No hay relaciones ni reportes.

- **Sin servidores ni conexiones.** La Lambda llama a DynamoDB por HTTPS con permisos de IAM: no hay usuario/contraseña ni VPC.
- **On-demand:** se paga por lectura y escritura. No hay capacidad que calcular.
- **Voto atómico:** `UpdateItem` con `ADD votes :one` suma en el servidor; aunque 50 personas voten a la vez, no se pierde ningún voto.

**Alternativa descartada: Amazon RDS (PostgreSQL o MySQL).** SQL es la opción correcta cuando hay relaciones, transacciones entre varias tablas o consultas que todavía no conoces. Pero una instancia RDS se paga por hora aunque esté sin uso, vive dentro de una VPC (la Lambda tendría que conectarse a ella) y hay que manejar el número de conexiones, porque cada ejecución simultánea de Lambda abre la suya. Para una tabla de preguntas es más costo y más complejidad sin beneficio.

**Alternativa descartada: Aurora Serverless v2.** Resuelve parte del problema de RDS: la capacidad sube y baja sola, e incluso puede pausarse cuando no hay actividad. Sigue necesitando VPC, mientras está activa cobra una capacidad mínima, y al reanudarse desde la pausa las primeras solicitudes tardan. Es una gran opción cuando *necesitas* SQL con carga variable. Esta app no necesita SQL.

**Limitación asumida: el listado usa `Scan`.** `Scan` lee toda la tabla y luego filtra por `kind`. Para los cientos de ítems de una demo es aceptable. En producción se crearía un **GSI** (índice secundario global) con `kind` como partition key para usar `Query`, que solo lee los ítems pedidos. Está explicado en un comentario en `app/backend/src/questions.ts`.

### Observabilidad: CloudWatch Logs + X-Ray con Powertools

- **Logs estructurados (JSON):** cada línea tiene campos (`level`, `message`, `function_request_id`, `path`...) y se puede consultar con CloudWatch Logs Insights en lugar de buscar texto.
- **X-Ray activo:** cada solicitud genera una traza que muestra cuánto tardó la Lambda y cuánto cada llamada a DynamoDB.
- **Powertools for AWS Lambda (TypeScript):** da ambas cosas con pocas líneas (`Logger` y `Tracer`), en lugar de armar el formato a mano.
- **Retención de 7 días:** por defecto los logs no se borran nunca y se paga por guardarlos.

### Infraestructura como código: Terraform

Todo lo que se hace con clics en la consola está también en `infra/terraform`, dividido en cinco módulos que coinciden con las etapas del webinar. La consola sirve para **aprender**; el código sirve para **repetir** sin errores, revisar los cambios en un pull request y destruir todo con un comando.

Se eligió Terraform (y no CloudFormation o CDK) porque es la herramienta de IaC más extendida y lo aprendido sirve en otras nubes.

### CI/CD: GitHub Actions con OIDC

El pipeline ejecuta los mismos tres comandos del deploy manual. Lo importante es **cómo se autentica**:

- **Sin access keys.** GitHub emite un token firmado en cada ejecución; AWS lo valida y entrega credenciales que duran una hora. No hay ningún secreto guardado que se pueda filtrar.
- **Confianza acotada.** El rol solo acepta tokens del repositorio `josedelcastillo/pucp-taller-aws-2026-12` y solo de la rama `main`.
- **Permisos acotados.** El rol puede actualizar una función, escribir en un bucket e invalidar una distribución. Nada más.

**Alternativa descartada: un usuario IAM con access keys guardadas como secrets.** Es lo que se ve en muchos tutoriales. Las llaves no vencen, se copian, se filtran en logs y hay que rotarlas a mano. OIDC elimina el problema de raíz.

### Actualización de la lista: polling cada 5 segundos

El navegador vuelve a pedir la lista cada 5 segundos. Es simple y suficiente para un taller.

**Alternativa descartada: WebSockets (API Gateway WebSocket API o AppSync).** Darían actualización instantánea, pero agregan manejo de conexiones y otro servicio que explicar. Es una buena extensión para después.

### Costos: presupuesto y límites

- **AWS Budgets** con alerta por correo al 80 % y al 100 %. Es lo primero que se crea.
- **Throttling** en el API: por encima del límite, API Gateway responde `429` sin invocar la Lambda.
- **PriceClass_100** en CloudFront, **arm64** en Lambda, **PITR desactivado** en DynamoDB y **7 días de logs**: decisiones pequeñas que mantienen el costo en el mínimo.

## Lo que esta arquitectura no tiene (a propósito)

Para que quepa en tres horas se dejaron fuera cosas que un sistema en producción sí necesita:

| Falta | Qué se usaría |
|---|---|
| Autenticación de usuarios y del moderador | Amazon Cognito + autorizador JWT en el HTTP API. Hoy el moderador usa una clave compartida (`ADMIN_KEY`): no identifica a nadie ni vence |
| Evitar votos repetidos de verdad | Registrar en el backend quién votó (requiere autenticación). El `localStorage` actual es solo experiencia de usuario |
| Protección contra abuso | AWS WAF delante de CloudFront, límites por IP |
| Dominio propio | Route 53 + certificado de ACM |
| Varios ambientes | Un state y un `tfvars` por ambiente (dev, prod), idealmente en cuentas separadas |
| Alarmas | CloudWatch Alarms sobre errores y latencia de la Lambda |
| Backups | Point-in-time recovery en DynamoDB |
