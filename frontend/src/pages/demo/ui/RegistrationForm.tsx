import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ActionButton, TextField, TextFieldInput } from '../../../shared/ui'
import type { Registration } from '../api/demoApi'
import { Brand } from './Onboarding'
import { Glyph } from './Icons'

export function RegistrationForm({ submit, back, busy, blocked, error }: {
  submit: (input: Registration) => void
  back: () => void
  busy: boolean
  blocked: boolean
  error: string
}) {
  const [displayName, setDisplayName] = useState('')
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])

  const errors = {
    displayName: /^[\p{L}\p{N} ]{2,20}$/u.test(displayName.trim()) ? '' : '닉네임을 2~20자의 문자, 숫자 또는 공백으로 입력해 주세요.',
    loginId: /^[a-z0-9_]{4,20}$/i.test(loginId.trim()) ? '' : '아이디를 영문, 숫자, 밑줄로 4~20자 입력해 주세요.',
    password: password.trim() && [...password].length >= 8 && [...password].length <= 64 &&
      !password.includes(String.fromCharCode(0)) && !/\p{Cs}/u.test(password) && new TextEncoder().encode(password).length <= 72
      ? '' : '비밀번호는 8~64자, UTF-8 기준 72바이트 이하여야 해요.',
    confirmation: confirmation && password === confirmation ? '' : '비밀번호가 일치하는지 확인해 주세요.',
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || blocked) return
    setSubmitted(true)
    const firstError = Object.entries(errors).find(([, message]) => message)
    if (firstError) {
      event.currentTarget.querySelector<HTMLInputElement>(`input[name="${firstError[0]}"]`)?.focus()
      return
    }
    submit({ displayName, loginId, password })
    setPassword('')
    setConfirmation('')
    setSubmitted(false)
  }

  const fields = [
    { name: 'displayName', label: '닉네임', value: displayName, set: setDisplayName, auto: 'nickname' },
    { name: 'loginId', label: '아이디', value: loginId, set: setLoginId, auto: 'username' },
    { name: 'password', label: '비밀번호', value: password, set: setPassword, auto: 'new-password' },
    { name: 'confirmation', label: '비밀번호 확인', value: confirmation, set: setConfirmation, auto: 'new-password' },
  ] as const

  return <main className="entry-page stage-register">
    <header className="entry-header"><Brand /></header>
    <section className="flow-panel entrance">
      <button type="button" className="icon-button flow-back" aria-label="로그인으로 돌아가기" disabled={busy} onClick={back}><Glyph name="back" /></button>
      <h1 ref={heading} tabIndex={-1}>회원가입</h1>
      <form className="login-form" onSubmit={onSubmit} noValidate>
        {fields.map(({ name, label, value, set, auto }) => {
          const errorText = submitted ? errors[name] : ''
          return <div key={name}>
            <TextField label={label} value={value} onValueChange={({ value }) => set(value)} invalid={!!errorText}>
              <TextFieldInput name={name} type={auto === 'new-password' ? 'password' : 'text'} required
                autoComplete={auto} aria-describedby={errorText ? `${name}-error` : undefined} />
            </TextField>
            {errorText && <p id={`${name}-error`} role="alert">{errorText}</p>}
          </div>
        })}
        {error && <p className="login-hint" role="alert">{error}</p>}
        <ActionButton type="submit" variant="brandSolid" size="large" disabled={busy || blocked}>{busy ? '가입 중…' : '가입하기'}<Glyph name="arrow" /></ActionButton>
      </form>
    </section>
  </main>
}
