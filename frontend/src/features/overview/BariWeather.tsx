import { useQuery } from '@tanstack/react-query'
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Snowflake,
  Sun,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { InfoTip } from '@/components/app/InfoTip'

const endpoint = 'https://api.open-meteo.com/v1/forecast'
const dayInBari = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' })
const forecast = z.object({
  daily_units: z.object({ temperature_2m_mean: z.literal('°C') }),
  daily: z.object({
    time: z.tuple([z.string()]),
    temperature_2m_mean: z.tuple([z.number()]),
    weather_code: z.tuple([z.number().int()]),
  }),
})

const conditions = {
  clear: Sun,
  partial: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: Snowflake,
  storm: CloudLightning,
}

function condition(code: number): keyof typeof conditions {
  if (code === 0) return 'clear'
  if ([1, 2].includes(code)) return 'partial'
  if (code === 3) return 'cloudy'
  if ([45, 48].includes(code)) return 'fog'
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle'
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow'
  if ([95, 96, 99].includes(code)) return 'storm'
  throw new Error('Unrecognized WMO weather code')
}

export function BariWeather({ now }: { now: Date }) {
  const { t } = useTranslation('overview')
  const day = dayInBari.format(now)
  const weather = useQuery({
    queryKey: ['bari-forecast', day],
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams({
        latitude: '41.125',
        longitude: '16.867',
        daily: 'temperature_2m_mean,weather_code',
        timezone: 'Europe/Rome',
        forecast_days: '1',
      })
      const response = await fetch(`${endpoint}?${query}`, {
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw new Error(`Forecast HTTP ${response.status}`)
      const { daily } = forecast.parse(await response.json())
      if (daily.time[0] !== day) throw new Error('Forecast is for a different day')
      return {
        average: Math.round(daily.temperature_2m_mean[0]),
        sky: condition(daily.weather_code[0]),
      }
    },
  })
  if (weather.isError)
    return (
      <button
        type="button"
        className="min-h-11 px-2 text-xs text-link"
        onClick={() => void weather.refetch()}
      >
        {t('weather.unavailable')}
      </button>
    )
  if (!weather.data)
    return (
      <span role="status" className="text-xs text-muted-foreground">
        {t('weather.loading')}
      </span>
    )
  const Icon = conditions[weather.data.sky]
  const description = t('weather.forecast', {
    average: weather.data.average,
    sky: t(`weather.${weather.data.sky}`),
  })
  return (
    <InfoTip
      className="min-h-11 gap-2 px-2 text-sm no-underline"
      title={description}
      label={description}
      rows={[
        {
          label: t('weather.source'),
          value: (
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-link underline"
            >
              Open-Meteo
            </a>
          ),
        },
      ]}
    >
      <Icon className="size-5 text-link" aria-hidden="true" />
      <span className="font-semibold">
        {t('weather.summary', { average: weather.data.average })}
      </span>
    </InfoTip>
  )
}
