import { useState, type ComponentProps, type ReactNode, type Ref } from 'react'
import { TextFieldInput } from '../../../shared/ui'
import { Glyph } from './Icons'

export function AuthHeading({ title, children, headingRef }: {
  title: string
  children: ReactNode
  headingRef: Ref<HTMLHeadingElement>
}) {
  return <div className="auth-heading">
    <div className="auth-heading-copy">
      <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
      <p>{children}</p>
    </div>
    <img src="/illustrations/latte.svg" alt="" width="64" height="64" />
  </div>
}

export function AuthPasswordInput({ label, ...props }: Omit<ComponentProps<typeof TextFieldInput>, 'type'> & { label: string }) {
  const [visible, setVisible] = useState(false)
  return <div className="auth-password">
    <TextFieldInput {...props} type={visible ? 'text' : 'password'} />
    <button type="button" className="auth-password-toggle" aria-label={`${label} ${visible ? '숨기기' : '표시'}`}
      onClick={() => setVisible(value => !value)}>
      <Glyph name={visible ? 'eyeOff' : 'eye'} size={20} />
    </button>
  </div>
}
