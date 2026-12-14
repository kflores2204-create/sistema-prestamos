import { describe, it, expect } from 'vitest'
import { totalesPedido, repartir, resumenPagos, validarPagos, validarOrden, armarPayload, puedeFinalizar, pagoVacio, pagarPorDefecto } from './pos'

const lineas = [{ id: 'p1', precio: 42, cantidad: 2, comentario: ' termino medio ' }, { id: 'p2', precio: 6, cantidad: 1 }]

describe('totalesPedido', () => {
  it('suma productos y delivery', () => {
    expect(totalesPedido(lineas, { delivery: 7 })).toEqual({ subtotal: 90, delivery: 7, total: 97, unidades: 3 })
  })
  it('cortesía deja el total en 0', () => {
    expect(totalesPedido(lineas, { cortesia: true }).total).toBe(0)
  })
})

describe('pagos', () => {
  it('reparte con céntimos al final', () => {
    expect(repartir(100, 3)).toEqual([33.33, 33.33, 33.34])
    expect(repartir(30, 1)).toEqual([30])
  })
  it('calcula vuelto y faltante', () => {
    const r = resumenPagos([{ ...pagoVacio(20), recibido: '50' }, { ...pagoVacio(5), metodo: 'yape' }], 30)
    expect(r).toMatchObject({ cobrado: 25, vuelto: 30, falta: 5, excede: false })
  })
  it('tarjeta exige referencia y 4 dígitos', () => {
    expect(validarPagos([{ ...pagoVacio(30), metodo: 'tarjeta_izipay' }], 30)).toMatch(/referencia/)
    expect(validarPagos([{ ...pagoVacio(30), metodo: 'tarjeta_izipay', referencia: '1234', ultimos4: '12' }], 30)).toMatch(/4 números/)
    expect(validarPagos([{ ...pagoVacio(30), metodo: 'tarjeta_izipay', referencia: '1234', ultimos4: '1234' }], 30)).toBe('')
  })
  it('no deja pagar de más ni recibir menos', () => {
    expect(validarPagos([pagoVacio(40)], 30)).toMatch(/superan/)
    expect(validarPagos([{ ...pagoVacio(30), recibido: '20' }], 30)).toMatch(/no alcanza/)
  })
})

describe('orden', () => {
  it('mesa exige mesa elegida y por defecto no cobra', () => {
    expect(validarOrden({ tipo: 'en_mesa', zona: 'z', mesa: null, lineas, pagar: false })).toMatch(/mesa/)
    expect(pagarPorDefecto('en_mesa')).toBe(false)
    expect(pagarPorDefecto('recojo')).toBe(true)
  })
  it('arma el payload sin pagos si es cortesía y con delivery solo en envíos', () => {
    const base = { localId: 'l', zona: 'z', tipo: 'recojo', lineas, pagar: true, pagos: [pagoVacio(90)], total: 0, cortesia: true, delivery: 7, clave: 'k' }
    const p = armarPayload(base)
    expect(p.pagos).toEqual([])
    expect(p.monto_delivery).toBe(0)
    expect(p.items[0]).toEqual({ producto_id: 'p1', cantidad: 2, comentario: 'termino medio', opciones: [] })
    const d = armarPayload({ ...base, tipo: 'delivery_express', cortesia: false, total: 97, pagos: [{ ...pagoVacio(97), metodo: 'tarjeta_izipay', referencia: '1', ultimos4: '4321' }] })
    expect(d.monto_delivery).toBe(7)
    expect(d.pagos[0]).toMatchObject({ medio: 'tarjeta', metodo: 'izipay', monto: 97, ultimos4: '4321', recibido: null })
  })
  it('finalizar solo si queda pagada o es cortesía', () => {
    expect(puedeFinalizar({ pagar: true, pagos: [pagoVacio(50)], total: 90, lineas })).toBe(false)
    expect(puedeFinalizar({ pagar: true, pagos: [pagoVacio(90)], total: 90, lineas })).toBe(true)
    expect(puedeFinalizar({ pagar: false, pagos: [], total: 0, cortesia: true, lineas })).toBe(true)
  })
})
