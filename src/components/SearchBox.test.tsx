import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SearchBox } from './SearchBox'

describe('SearchBox', () => {
  it('é um form GET para /search com input q', () => {
    const { container } = render(<SearchBox q="fhir" />)
    const form = container.querySelector('form')
    expect(form).toHaveAttribute('action', '/search')
    expect(form).toHaveAttribute('method', 'get')
    expect(form).toHaveAttribute('role', 'search')
    const input = screen.getByLabelText(/buscar no portal/i)
    expect(input).toHaveAttribute('name', 'q')
    expect(input).toHaveValue('fhir')
  })

  it('tem botão de submit', () => {
    render(<SearchBox q="" />)
    expect(screen.getByRole('button', { name: /buscar/i })).toBeInTheDocument()
  })
})
