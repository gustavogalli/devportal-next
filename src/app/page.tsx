import type { Metadata } from "next";
import Link from "next/link";
import { routePaths } from "@/lib/routePaths";

// Phase 3 Wave 12 batch 1 (re)entregue 2026-06-19 — Home (port de
// devportal-react HomePage), adaptada ao stack novo (Node BFF na VM HML,
// sem Drupal no caminho). Hero + fluxo + 4 feature cards. Server Component.

// A home é a página pública mais indexada — sem metadata própria o título da aba
// herdava só o `default` do root layout (indistinguível do template base). O
// template do layout ('%s — Portal do Desenvolvedor DASA') completa o sufixo.
export const metadata: Metadata = {
  title: "Início",
  description:
    "Explore as APIs de saúde DASA, crie apps, gerencie credenciais e teste endpoints no sandbox seguro.",
};

const features = [
  {
    title: "Catálogo vivo",
    description:
      "APIs HML publicadas no Apigee, carregadas pelo BFF Node a partir do registry local.",
  },
  {
    title: "Apps & credenciais",
    description:
      "Crie apps, gere consumer keys e gerencie rotação/revogação com proteção CSRF.",
  },
  {
    title: "Sandbox seguro",
    description:
      "Teste endpoints pela spec OpenAPI com guarda SSRF e allowlist .dasa.com.br.",
  },
  {
    title: "Backend Node BFF",
    description:
      "O BFF intermedia o Apigee Management API; o navegador nunca fala direto com o Apigee.",
  },
];

export default function Home() {
  return (
    <section className="home-stack">
      <div className="hero-grid">
        <div className="hero-copy">
          <span className="eyebrow">Developer Portal DASA</span>
          <h1>APIs de saúde para integrar com segurança e velocidade.</h1>
          <p>
            Experiência Next.js conectada ao Node BFF para discovery,
            autenticação, catálogo, apps e sandbox sobre o Apigee HML.
          </p>
          <div className="button-row">
            <Link className="button primary" href={routePaths.signIn}>
              Entrar para explorar APIs
            </Link>
            <Link className="button ghost" href={routePaths.apis}>
              Ver catálogo
            </Link>
          </div>
        </div>

        <aside className="hero-panel" aria-label="Fluxo de integração">
          <span className="eyebrow">Fluxo de trabalho</span>
          <ol>
            <li>Crie sua conta no portal.</li>
            <li>Consulte os products públicos do Apigee.</li>
            <li>Crie apps e gere credenciais com proteção CSRF.</li>
            <li>Teste endpoints pelo sandbox seguro.</li>
          </ol>
        </aside>
      </div>

      <div className="feature-strip">
        {features.map((feature) => (
          <article className="feature-card" key={feature.title}>
            <h2>{feature.title}</h2>
            <p>{feature.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
