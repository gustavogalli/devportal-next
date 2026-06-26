// Marca "Dasa for Developers" — aproximação do monograma do handoff (Figma).
// ⚠️ Placeholder geométrico em currentColor. Substituir pelo SVG OFICIAL da
// marca DASA quando o arquivo de logo for fornecido pelo designer.

export default function DasaLogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={(size * 4) / 3}
      height={size}
      viewBox="0 0 32 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Dasa"
    >
      {/* Duas "lentes" espelhadas formando o monograma. */}
      <path
        d="M2 2h9c6.075 0 11 4.925 11 10s-4.925 10-11 10H2V2Zm6 5v10h3a5 5 0 0 0 0-10H8Z"
        fill="currentColor"
      />
      <path
        d="M30 22h-9C14.925 22 10 17.075 10 12S14.925 2 21 2h9v20Zm-6-5V7h-3a5 5 0 0 0 0 10h3Z"
        fill="currentColor"
        opacity="0.55"
      />
    </svg>
  )
}
