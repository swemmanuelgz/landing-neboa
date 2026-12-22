import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adaptarHorario, estaDiaCerrado, esSoloMediodia, obtenerHorariosValidos } from '../src/lib/horario.js'

const base = {
  weekly: [
    { dow: 1, name: 'Lunes', closed: true },
    { dow: 3, name: 'Miércoles', closed: false, lunch_only: true },
    { dow: 5, name: 'Viernes', closed: false, lunch_only: false },
  ],
  shifts: [
    { type: 'mediodia', from: '13:00:00', to: '14:00:00' },
    { type: 'noche', from: '20:30:00', to: '21:00:00' },
  ],
}
const MEDIODIA = ['13:00', '13:30', '14:00']
const NOCHE = ['20:30', '21:00']

// 2026-12-23 es miércoles (3), 2026-12-25 viernes (5), 2026-12-28 lunes (1)
const horas = (dow, fecha, exceptions) => {
  const h = adaptarHorario({ ...base, exceptions })
  return obtenerHorariosValidos(dow, fecha, h.horariosPorDia, h.excepcionesPorFecha, h.configuracion, h.servicioPorFecha)
}

test('sin lunch_open/dinner_open se mantiene el comportamiento actual', () => {
  assert.deepEqual(horas(5, '2026-12-25', []), [...MEDIODIA, ...NOCHE])
  assert.deepEqual(horas(3, '2026-12-23', []), MEDIODIA)
  assert.deepEqual(horas(1, '2026-12-28', []), [])
  assert.deepEqual(horas(3, '2026-12-23', [{ date: '2026-12-23', type: 'cena_especial' }]), [...MEDIODIA, ...NOCHE])
  assert.deepEqual(horas(5, '2026-12-25', [{ date: '2026-12-25', type: 'cierre', closed: true }]), [])
})

test('lunch_open=false quita el mediodía y deja la noche', () => {
  const ex = [{ date: '2026-12-25', type: 'cierre_mediodia', lunch_open: false, dinner_open: true }]
  assert.deepEqual(horas(5, '2026-12-25', ex), NOCHE)
})

test('dinner_open=true da noche en un día solo mediodía', () => {
  const ex = [{ date: '2026-12-23', type: 'cena_especial', lunch_open: true, dinner_open: true }]
  assert.deepEqual(horas(3, '2026-12-23', ex), [...MEDIODIA, ...NOCHE])
})

test('dinner_open=false quita la noche', () => {
  const ex = [{ date: '2026-12-25', type: 'otro', lunch_open: true, dinner_open: false }]
  assert.deepEqual(horas(5, '2026-12-25', ex), MEDIODIA)
})

test('ambos false: día cerrado, y ambos true abre un día cerrado por semana', () => {
  const cerrado = [{ date: '2026-12-25', type: 'cierre', closed: true, lunch_open: false, dinner_open: false }]
  const h = adaptarHorario({ ...base, exceptions: cerrado })
  assert.equal(estaDiaCerrado(5, '2026-12-25', h.horariosPorDia, h.excepcionesPorFecha, h.servicioPorFecha), true)
  assert.deepEqual(horas(5, '2026-12-25', cerrado), [])

  const abierto = [{ date: '2026-12-28', type: 'otro', lunch_open: true, dinner_open: true }]
  assert.deepEqual(horas(1, '2026-12-28', abierto), [...MEDIODIA, ...NOCHE])
})

test('esSoloMediodia usa los campos del día cuando vienen', () => {
  const ex = [{ date: '2026-12-25', type: 'otro', lunch_open: true, dinner_open: false }]
  const h = adaptarHorario({ ...base, exceptions: ex })
  assert.equal(esSoloMediodia(5, '2026-12-25', h.horariosPorDia, h.excepcionesPorFecha, h.servicioPorFecha), true)
})

test('el día con servicio parcial no se marca como cerrado en excepcionesPorFecha', () => {
  const ex = [{ date: '2026-12-25', type: 'cierre_mediodia', closed: true, lunch_open: false, dinner_open: true }]
  const h = adaptarHorario({ ...base, exceptions: ex })
  assert.equal(h.excepcionesPorFecha.has('2026-12-25'), false)
})
