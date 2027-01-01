import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const redirect = window.location.origin
  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect } })
    if (error) setMessage(error.message)
  }
  const sendSignInLink = async (event: React.FormEvent) => {
    event.preventDefault()
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } })
    setMessage(error ? error.message : 'Check your email for the sign-in link.')
  }
  return (
    <div className="login row g-0">
      <section className="col-12 col-md-5"><h1>Habit Tracker</h1><p>Log your day, then see your month and year.</p></section>
      <div className="login-form-column col-12 col-md-7">
        <form className="card" onSubmit={sendSignInLink}>
          <h2>Sign in</h2>
          <button type="button" onClick={signInWithGoogle}>Continue with Google</button>
          <label>Email address<input type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
          <button className="primary">Send sign-in link</button>
          <p role="status">{message}</p>
        </form>
      </div>
    </div>
  )
}
