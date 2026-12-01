/** Appointment preferences against the service catalogue (Swift `ServiceTariffs.options`). */
import type { ServiceRate, TrainingService } from '@/api/types'

/** Choosable rates of a service: the active ones (archived rates are history only). */
export function rateOptions(service: TrainingService | undefined): ServiceRate[] {
  return service ? service.rates.filter((rate) => !rate.archived) : []
}
