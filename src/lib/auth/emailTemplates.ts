// Phase 5 Wave 11.1.1 — Email templates (PT-BR).
//
// Portal DASA é PT-BR fixo. Templates inline com tokens DASA visuais para
// manter consistência sem rich CMS. Wave 11.1.1.1 (futura) — extrair para
// MDX se forem editados frequentemente.
//
// Defesa: TODOS os inputs (firstName, link, etc) são HTML-escaped via
// escapeHtml() antes de interpolar. Subject NUNCA contém input dinâmico
// (defesa contra header injection — embora mailer já valide CRLF).

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const FOOTER = `
<hr style="border:none;border-top:1px solid #e0e0e0;margin:24px 0">
<p style="font-size:12px;color:#666">
Este é um email automático do Portal do Desenvolvedor DASA.<br>
Não responda — em caso de dúvida, fale com <a href="mailto:suporte@dasa.com.br">suporte@dasa.com.br</a>.
</p>
`

const STYLES = `body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:24px auto;padding:0 16px;color:#000f40;line-height:1.5}a.btn{display:inline-block;background:#000f40;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;margin:16px 0}h1{font-size:22px;margin:16px 0}p{margin:12px 0}`

export type VerifyEmailTemplateInput = {
  firstName: string | null
  verifyUrl: string
}

export function verifyEmailTemplate(input: VerifyEmailTemplateInput): {
  subject: string
  html: string
  text: string
} {
  const greeting = input.firstName
    ? `Olá, ${escapeHtml(input.firstName)}!`
    : 'Olá!'
  const urlEsc = escapeHtml(input.verifyUrl)
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Confirme seu email</title><style>${STYLES}</style></head><body>
<h1>Portal do Desenvolvedor DASA</h1>
<p>${greeting}</p>
<p>Recebemos um cadastro com este email no Portal do Desenvolvedor DASA. Para confirmar e seguir para a aprovação do administrador, clique no botão abaixo:</p>
<p><a href="${urlEsc}" class="btn">Confirmar meu email</a></p>
<p style="font-size:13px;color:#52607a">Se o botão não funcionar, copie e cole no navegador:<br><code>${urlEsc}</code></p>
<p style="font-size:13px;color:#52607a">O link expira em 1 hora. Se você não fez este cadastro, ignore.</p>
${FOOTER}
</body></html>`
  const text = `Portal do Desenvolvedor DASA — Confirme seu email

${greeting.replace(/<[^>]+>/g, '')}

Recebemos um cadastro com este email. Para confirmar, acesse:
${input.verifyUrl}

O link expira em 1 hora. Se você não fez este cadastro, ignore.

— Portal DASA`
  return {
    subject: 'Confirme seu email — Portal do Desenvolvedor DASA',
    html,
    text,
  }
}

export type WelcomeTemplateInput = {
  firstName: string | null
  loginUrl: string
}

export function welcomeTemplate(input: WelcomeTemplateInput): {
  subject: string
  html: string
  text: string
} {
  const greeting = input.firstName
    ? `Olá, ${escapeHtml(input.firstName)}!`
    : 'Olá!'
  const urlEsc = escapeHtml(input.loginUrl)
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Conta aprovada</title><style>${STYLES}</style></head><body>
<h1>Bem-vindo ao Portal DASA</h1>
<p>${greeting}</p>
<p>Sua conta foi aprovada pelo administrador. Você já pode acessar o Portal do Desenvolvedor DASA para gerenciar suas APIs, apps e credenciais.</p>
<p><a href="${urlEsc}" class="btn">Acessar o portal</a></p>
${FOOTER}
</body></html>`
  const text = `Portal do Desenvolvedor DASA — Conta aprovada

${greeting.replace(/<[^>]+>/g, '')}

Sua conta foi aprovada. Acesse: ${input.loginUrl}

— Portal DASA`
  return {
    subject: 'Sua conta foi aprovada — Portal DASA',
    html,
    text,
  }
}

export type PasswordResetTemplateInput = {
  firstName: string | null
  resetUrl: string
}

export function passwordResetTemplate(input: PasswordResetTemplateInput): {
  subject: string
  html: string
  text: string
} {
  const greeting = input.firstName
    ? `Olá, ${escapeHtml(input.firstName)}!`
    : 'Olá!'
  const urlEsc = escapeHtml(input.resetUrl)
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Redefinir senha</title><style>${STYLES}</style></head><body>
<h1>Redefinir senha</h1>
<p>${greeting}</p>
<p>Recebemos um pedido de redefinição de senha. Clique no botão abaixo para definir uma nova senha:</p>
<p><a href="${urlEsc}" class="btn">Redefinir minha senha</a></p>
<p style="font-size:13px;color:#52607a">Se o botão não funcionar, copie e cole no navegador:<br><code>${urlEsc}</code></p>
<p style="font-size:13px;color:#52607a">O link expira em 1 hora. Se você não pediu, ignore — sua senha continua a mesma.</p>
${FOOTER}
</body></html>`
  const text = `Portal do Desenvolvedor DASA — Redefinir senha

${greeting.replace(/<[^>]+>/g, '')}

Para redefinir, acesse: ${input.resetUrl}

O link expira em 1 hora. Se você não pediu, ignore.

— Portal DASA`
  return {
    subject: 'Redefinir senha — Portal DASA',
    html,
    text,
  }
}

export type AdminNotifyNewUserTemplateInput = {
  newUserEmail: string
  newUserFirstName: string | null
  newUserLastName: string | null
  adminUrl: string
}

export function adminNotifyNewUserTemplate(
  input: AdminNotifyNewUserTemplateInput,
): { subject: string; html: string; text: string } {
  const name =
    [input.newUserFirstName, input.newUserLastName].filter(Boolean).join(' ') ||
    '(sem nome)'
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Novo cadastro</title><style>${STYLES}</style></head><body>
<h1>Novo cadastro aguardando aprovação</h1>
<p>Um novo developer verificou o email e aguarda aprovação.</p>
<ul>
<li><strong>Nome:</strong> ${escapeHtml(name)}</li>
<li><strong>Email:</strong> ${escapeHtml(input.newUserEmail)}</li>
</ul>
<p><a href="${escapeHtml(input.adminUrl)}" class="btn">Ver na área admin</a></p>
${FOOTER}
</body></html>`
  const text = `Novo cadastro Portal DASA

Nome: ${name}
Email: ${input.newUserEmail}

Aprovar em: ${input.adminUrl}`
  return {
    subject: 'Novo cadastro aguardando aprovação — Portal DASA',
    html,
    text,
  }
}
