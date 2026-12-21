import { useItems } from '../useItems';
import { ItemList } from './ItemList';

export function TopicsTab() {
  const { items, loading, error, replaceItem } = useItems('topic');

  return (
    <>
      <p className="intro">¿De qué quieres que trate el próximo webinar? Vota los temas que más te interesan.</p>
      <ItemList
        items={items}
        loading={loading}
        error={error}
        emptyMessage="No hay temas cargados. Se crean con Terraform (módulo data)."
        showAuthor={false}
        onVoted={replaceItem}
      />
    </>
  );
}
