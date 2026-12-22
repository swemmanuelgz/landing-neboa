import { useState, useEffect } from 'react'
import { adaptarHorario } from '../lib/horario.js'

// El horario vive en nexum-restaurant. La landing lo lee a través de /api/horario
// (función serverless de Vercel que llama a agent-restaurant-info con el token del
// restaurante; el token nunca llega al navegador).
const HORARIO_URL = '/api/horario'

// Una sola petición por carga de página aunque haya varios componentes usando el hook.
let peticion = null
function pedirHorario() {
  if (!peticion) {
    peticion = fetch(HORARIO_URL, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        const data = await res.json().catch(() => null)
        if (!res.ok || !data || data.ok !== true) throw new Error(data?.error || `HTTP ${res.status}`)
        return adaptarHorario(data)
      })
      .catch((e) => {
        peticion = null // permite reintentar en el siguiente montaje
        throw e
      })
  }
  return peticion
}

export const useHorario = () => {
  const [estado, setEstado] = useState({
    horariosPorDia: null,
    configuracion: null,
    excepcionesPorFecha: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
    let vivo = true
    pedirHorario()
      .then((h) => vivo && setEstado({ ...h, loading: false, error: null }))
      .catch((err) => {
        console.error('useHorario: error cargando horarios', err)
        if (vivo) setEstado((s) => ({ ...s, loading: false, error: err }))
      })
    return () => { vivo = false }
  }, [])

  return estado
}

export { formatTime, generarHoras, estaDiaCerrado, esSoloMediodia, obtenerHorariosValidos } from '../lib/horario.js'
