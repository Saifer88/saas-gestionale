import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { changeLanguage, currentLanguage, supportedLanguages, type AppLanguage } from '@/i18n'

interface LanguageSelectProps {
  id?: string
  'aria-describedby'?: string
}

/** App language picker. Only Italian today; new languages appear automatically. */
export function LanguageSelect({ id, 'aria-describedby': describedBy }: LanguageSelectProps) {
  const { t, i18n } = useTranslation()
  const value = supportedLanguages.includes(i18n.language as AppLanguage)
    ? (i18n.language as AppLanguage)
    : currentLanguage()

  return (
    <Select value={value} onValueChange={(lng) => void changeLanguage(lng as AppLanguage)}>
      <SelectTrigger id={id} aria-describedby={describedBy} className="w-full sm:w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {supportedLanguages.map((lng) => (
          <SelectItem key={lng} value={lng}>
            {t(`language.${lng}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
