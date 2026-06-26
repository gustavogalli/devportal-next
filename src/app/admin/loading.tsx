import PageSkeleton from '@/components/PageSkeleton'

// Cobre todas as subrotas /admin/* (catalog, content, users, partner-access,
// platform-sync, config). O layout admin resolve a sessão antes de renderizar;
// este skeleton dá feedback durante essa resolução + o fetch de dados da página.
export default function Loading() {
  return <PageSkeleton label="Carregando a administração…" />
}
