import { describe, it, expect } from 'vitest'
import { tieneContrasena, validarContrasenaNueva, validarCorreo, validarCelular, separarCelular, datosDePerfil, nombreCompleto, iniciales, usaGoogle } from './perfil'

describe('perfil', () => {
  it('valida correos', () => {
    expect(validarCorreo('a@b.pe')).toBe(true)
    expect(validarCorreo('a@b')).toBe(false)
    expect(validarCorreo('a b@c.pe')).toBe(false)
  })
  it('celular peruano: 9 digitos empezando en 9, se normaliza', () => {
    expect(validarCelular('+51', '987 654 321')).toEqual({ ok: true, celular: '+51987654321' })
    expect(validarCelular('+51', '887654321').ok).toBe(false)
    expect(validarCelular('+51', '98765432').ok).toBe(false)
  })
  it('celular vacio es valido; letras no; pais desconocido no', () => {
    expect(validarCelular('+51', '')).toEqual({ ok: true, celular: '' })
    expect(validarCelular('+51', '98a654321').ok).toBe(false)
    expect(validarCelular('+999', '123456').ok).toBe(false)
  })
  it('celular de otro pais: 6 a 12 digitos', () => {
    expect(validarCelular('+57', '3001234567').celular).toBe('+573001234567')
    expect(validarCelular('+57', '123').ok).toBe(false)
  })
  it('separa el codigo mas largo que coincida', () => {
    expect(separarCelular('+593991234567')).toEqual({ codigo: '+593', numero: '991234567' })
    expect(separarCelular('+51987654321')).toEqual({ codigo: '+51', numero: '987654321' })
    expect(separarCelular('')).toEqual({ codigo: '+51', numero: '' })
  })
  it('lee perfil desde user_metadata, con respaldo en full_name', () => {
    const p = datosDePerfil({ email: 'x@y.pe', user_metadata: { full_name: 'Kevin Flores Ríos' } })
    expect(p.nombres).toBe('Kevin'); expect(p.apellidos).toBe('Flores Ríos'); expect(p.correo).toBe('x@y.pe')
    expect(datosDePerfil({ user_metadata: { nombres: 'Ana', apellidos: 'Paz' } }).nombres).toBe('Ana')
  })
  it('nombre completo e iniciales', () => {
    expect(nombreCompleto({ nombres: ' Ana ', apellidos: '' })).toBe('Ana')
    expect(iniciales('Kevin Flores Ríos')).toBe('KF')
    expect(iniciales('')).toBe('U')
  })
  it('detecta cuenta de Google', () => {
    expect(usaGoogle({ app_metadata: { provider: 'google' } })).toBe(true)
    expect(usaGoogle({ app_metadata: { provider: 'email' } })).toBe(false)
  })
  it('valida la contraseña nueva', () => {
    expect(validarContrasenaNueva('abc123', 'abc123')).toMatch(/8 caracteres/)
    expect(validarContrasenaNueva('sololetras', 'sololetras')).toMatch(/letras y números/)
    expect(validarContrasenaNueva('Clave1234', 'Clave12345')).toMatch(/no coinciden/)
    expect(validarContrasenaNueva('Clave1234', 'Clave1234', 'Clave1234')).toMatch(/distinta/)
    expect(validarContrasenaNueva('Clave1234', 'Clave1234', 'Otra1234')).toBeNull()
  })
  it('detecta si la cuenta tiene contraseña', () => {
    expect(tieneContrasena({ app_metadata: { providers: ['google', 'email'] } })).toBe(true)
    expect(tieneContrasena({ app_metadata: { provider: 'google' } })).toBe(false)
  })
})
