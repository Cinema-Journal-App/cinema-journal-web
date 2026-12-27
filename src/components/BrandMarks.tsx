import { chainLogo, formatMarks, logoUrl } from '@/lib/brands'

export function ChainMark({ name, date, size = 24 }: { name: string; date?: string; size?: number }) {
  const logo = chainLogo(name, date)
  if (!logo) return null
  return <img src={logoUrl(logo)} alt="" loading="lazy" width={size} height={size}
    className="aspect-square shrink-0 rounded-md bg-white object-contain p-0.5" />
}

// 以标签字号为单位校准各字标的宽度，双行标和横向标按原比例居中。
const logoWidth: Record<string, number> = {
  'format-imax': 4.46, 'format-dolby-cinema': 7.75, 'format-dolby-vision': 6.94, 'format-dolby-atmos': 7.29,
  'format-dolby-vision-atmos': 3.66, 'format-dolby-cinema-legacy': 8.78, 'format-dolby-vision-legacy': 8.27,
  'format-dolby-atmos-legacy': 8.45, 'format-cinity': 3.97, 'format-cinity-led': 6.7, 'format-cled': 3.37,
  'format-cgs': 8.4, 'format-luxe': 3.84, 'format-onyx': 3.4, 'format-4dx': 2.47, 'format-mx4d': 3.03,
  'format-dtsx': 3.03, 'format-screenx': 6.16,
}

export function FormatMark({ format, special, date, compact, outline }: {
  format?: string; special?: string | null; date?: string; compact?: boolean; outline?: boolean
}) {
  const marks = formatMarks({ format, special, date }, compact)
  if (!marks.length) return null
  const label = [format && '制式 ' + format, special && '特效厅 ' + special].filter(Boolean).join('，')
  return <span className={`format-marks${outline ? ' format-outline' : ''}`} role="img" title={label} aria-label={label}>
    {marks.map(({ logo, text, color }, index) => <span key={index} className="format-chip"
      style={{ '--tint': color } as React.CSSProperties}>
      {logo && <span className="format-logo" data-logo={logo}
        style={{ width: logoWidth[logo] + 'em', maskImage: `url("${logoUrl(logo)}")` }} />}
      {text && <span className="truncate">{text}</span>}
    </span>)}
  </span>
}
