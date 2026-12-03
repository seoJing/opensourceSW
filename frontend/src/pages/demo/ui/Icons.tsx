import type { CSSProperties } from 'react'
import { IconEyeLine, IconEyeSlashLine } from '@karrotmarket/react-monochrome-icon'
import { IconArrowRightLine, IconArrowLeftLine, IconMagnifyingglassLine, IconPersonLine, IconLocationpinLine, IconXmarkLine, IconCrosshairLine, IconPlusLine, IconMinusLine, IconCheckmarkLine, IconCupHeatwaveLine, IconBracketLeftArrowRightLine, IconArrowClockwiseCircularLine, IconCheckmarkClipboardLine, IconArrowUpRightLine, IconChevronRightLine, IconHeartLine, IconHeartFill, IconClockLine, IconGearLine, IconTrashcanLine } from '@karrotmarket/react-monochrome-icon'

export type IconName = 'arrow' | 'back' | 'search' | 'user' | 'pin' | 'close' | 'location' | 'plus' | 'minus' | 'check' | 'cup' | 'logout' | 'reset' | 'copy' | 'external' | 'chevron' | 'heart' | 'heartFilled' | 'clock' | 'settings' | 'trash' | 'eye' | 'eyeOff'
const icons = {
  eye: IconEyeLine, eyeOff: IconEyeSlashLine,
  heart: IconHeartLine, heartFilled: IconHeartFill, clock: IconClockLine, settings: IconGearLine, trash: IconTrashcanLine,
  arrow: IconArrowRightLine, back: IconArrowLeftLine, search: IconMagnifyingglassLine,
  user: IconPersonLine, pin: IconLocationpinLine, close: IconXmarkLine, location: IconCrosshairLine,
  plus: IconPlusLine, minus: IconMinusLine, check: IconCheckmarkLine, cup: IconCupHeatwaveLine,
  logout: IconBracketLeftArrowRightLine, reset: IconArrowClockwiseCircularLine,
  copy: IconCheckmarkClipboardLine, external: IconArrowUpRightLine, chevron: IconChevronRightLine,
}
export function Glyph({ name, size = 22, style }: { name: IconName; size?: number; style?: CSSProperties }) {
  const Component = icons[name]
  return <Component aria-hidden="true" width={size} height={size} style={style} />
}
