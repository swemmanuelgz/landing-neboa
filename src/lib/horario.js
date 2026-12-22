// Lógica pura del horario (sin React) para poder probarla con node --test.

const NOMBRES_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const hhmm = (t) => (t ? String(t).slice(0, 5) : null)

/**
 * Pasa una excepción de nexum al vocabulario de la landing.
 * nexum: { date, type: 'cierre' | 'cena_especial' | 'aforo_reducido' | 'otro', closed, description }
 * landing: 'cerrado' | 'cena_especial' (aforo_reducido / otro se pueden reservar con normalidad).
 */
function tipoExcepcion(e) {
  if (e.closed === true || e.type === 'cierre') return 'cerrado'
  if (e.type === 'cena_especial') return 'cena_especial'
  return null
}

/**
 * Adapta la respuesta de /api/horario a las estructuras que ya usan Horario y Reservas:
 *  - horariosPorDia: Map<dia_semana, { dia_semana, nombre, cerrado, solo_mediodia }>
 *  - configuracion: { turno_mediodia_inicio/fin, turno_noche_inicio/fin }
 *  - excepcionesPorFecha: Map<'YYYY-MM-DD', 'abierto' | 'cerrado' | 'cena_especial'>
 *  - servicioPorFecha: Map<'YYYY-MM-DD', { mediodia, noche }> con lunch_open/dinner_open del
 *    backend (ya combinan horario semanal y excepciones). Si falta, se usa lo anterior.
 */
export function adaptarHorario(d) {
  const horariosPorDia = new Map(
    (d.weekly || []).map((w) => [
      Number(w.dow),
      {
        dia_semana: Number(w.dow),
        nombre: w.name || NOMBRES_DIA[Number(w.dow)],
        cerrado: w.closed === true,
        solo_mediodia: w.lunch_only === true,
      },
    ]),
  )

  const turno = (tipo) => (d.shifts || []).find((s) => s.type === tipo) || null
  const mediodia = turno('mediodia')
  const noche = turno('noche')
  const configuracion = {
    turno_mediodia_inicio: hhmm(mediodia?.from),
    turno_mediodia_fin: hhmm(mediodia?.to),
    turno_noche_inicio: hhmm(noche?.from),
    turno_noche_fin: hhmm(noche?.to),
  }

  const excepcionesPorFecha = new Map()
  const servicioPorFecha = new Map()
  for (const e of d.exceptions || []) {
    const fecha = String(e.date ?? '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) continue
    const conServicio = typeof e.lunch_open === 'boolean' && typeof e.dinner_open === 'boolean'
    if (conServicio) servicioPorFecha.set(fecha, { mediodia: e.lunch_open, noche: e.dinner_open })
    const tipo = tipoExcepcion(e)
    // Con servicio parcial (mediodía o noche abiertos) el día no está cerrado aunque venga closed.
    if (tipo && !(conServicio && tipo === 'cerrado' && (e.lunch_open || e.dinner_open))) excepcionesPorFecha.set(fecha, tipo)
  }

  return { horariosPorDia, configuracion, excepcionesPorFecha, servicioPorFecha }
}

/** Formatea 'HH:MM:SS' → 'HH:MM' */
export const formatTime = (t) => (t ? String(t).slice(0, 5) : '')

/** Genera slots cada 30 min entre inicio y fin (inclusive) */
export const generarHoras = (inicio, fin) => {
  const horas = []
  if (!inicio || !fin) return horas
  let [h, m] = inicio.split(':').map(Number)
  const [finH, finM] = fin.split(':').map(Number)
  while (h < finH || (h === finH && m <= finM)) {
    horas.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
    m += 30
    if (m >= 60) { m = 0; h++ }
  }
  return horas
}

/**
 * ¿Está cerrado este día/fecha?
 * Prioridad: servicio del día (lunch_open/dinner_open) > excepción abierta > excepción cerrada > horario semanal
 */
export const estaDiaCerrado = (diaSemana, fecha, horariosPorDia, excepcionesPorFecha, servicioPorFecha) => {
  const servicio = servicioPorFecha?.get(fecha)
  if (servicio) return !servicio.mediodia && !servicio.noche
  const excepcion = excepcionesPorFecha?.get(fecha)
  if (excepcion === 'abierto') return false
  if (excepcion === 'cerrado') return true
  return horariosPorDia?.get(diaSemana)?.cerrado ?? false
}

/**
 * ¿Este día solo abre a mediodía (sin cenas)?
 * Prioridad: servicio del día > cena_especial override > horario semanal
 */
export const esSoloMediodia = (diaSemana, fecha, horariosPorDia, excepcionesPorFecha, servicioPorFecha) => {
  const servicio = servicioPorFecha?.get(fecha)
  if (servicio) return servicio.mediodia && !servicio.noche
  if (excepcionesPorFecha?.get(fecha) === 'cena_especial') return false
  return horariosPorDia?.get(diaSemana)?.solo_mediodia ?? false
}

/**
 * Devuelve los slots de hora disponibles para reservar en una fecha dada.
 * Usa los turnos de configuracion_restaurante de la BD.
 */
export const obtenerHorariosValidos = (diaSemana, fecha, horariosPorDia, excepcionesPorFecha, configuracion, servicioPorFecha) => {
  if (!configuracion) return []
  if (estaDiaCerrado(diaSemana, fecha, horariosPorDia, excepcionesPorFecha, servicioPorFecha)) return []

  const servicio = servicioPorFecha?.get(fecha)
  const slots = []
  if (!servicio || servicio.mediodia) {
    slots.push(...generarHoras(formatTime(configuracion.turno_mediodia_inicio), formatTime(configuracion.turno_mediodia_fin)))
  }
  const conNoche = servicio ? servicio.noche : !esSoloMediodia(diaSemana, fecha, horariosPorDia, excepcionesPorFecha)
  if (conNoche) {
    slots.push(...generarHoras(formatTime(configuracion.turno_noche_inicio), formatTime(configuracion.turno_noche_fin)))
  }

  return slots
}
