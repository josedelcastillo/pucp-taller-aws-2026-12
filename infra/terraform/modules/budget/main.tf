# Presupuesto mensual con alertas por correo.
#
# OJO: un Budget AVISA, no apaga nada. Si el gasto sigue subiendo, hay que
# entrar a la cuenta y borrar los recursos. Además, los datos de facturación
# tienen varias horas de retraso.
#
# El presupuesto cubre TODA la cuenta (no solo este proyecto): en una cuenta
# de práctica es justo lo que se quiere vigilar.

resource "aws_budgets_budget" "monthly" {
  name         = "${var.project}-mensual"
  budget_type  = "COST"
  limit_amount = tostring(var.limit_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Alerta 1: el gasto real llegó al 80 % del monto.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.email]
  }

  # Alerta 2: el gasto real llegó al 100 %.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.email]
  }
}
