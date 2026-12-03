import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { RegistrationForm } from './RegistrationForm'

it('validates matching passwords and clears credentials before returning to login', () => {
  const submit = vi.fn()
  const back = vi.fn()
  render(<RegistrationForm submit={submit} back={back} busy={false} blocked={false} error="" />)
  fireEvent.change(screen.getByLabelText('닉네임'), { target: { value: '카페 독자' } })
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'CafeReader' } })
  const password = screen.getByLabelText('비밀번호', { exact: true })
  const confirmation = screen.getByLabelText('비밀번호 확인', { exact: true })
  fireEvent.change(password, { target: { value: 'test-password' } })
  fireEvent.change(confirmation, { target: { value: 'wrong-password' } })
  fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
  expect(screen.getByRole('alert')).toHaveTextContent('비밀번호가 일치')
  expect(submit).not.toHaveBeenCalled()
  fireEvent.change(confirmation, { target: { value: 'test-password' } })
  fireEvent.click(screen.getByRole('button', { name: '가입하기' }))
  expect(submit).toHaveBeenCalledWith({ displayName: '카페 독자', loginId: 'CafeReader', password: 'test-password' })
  expect(password).toHaveValue('')
  expect(confirmation).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: '로그인으로 돌아가기' }))
  expect(back).toHaveBeenCalledOnce()
})
