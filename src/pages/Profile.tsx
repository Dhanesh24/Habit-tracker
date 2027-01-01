import { useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type Props = {
  user: User
  onSaved: (user: User) => void
  onCancel: () => void
}

type ProfileIconName = 'user' | 'mail' | 'lock' | 'check' | 'arrow-left'

function ProfileIcon({ name }: { name: ProfileIconName }) {
  return (
    <svg className="profile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === 'user' ? <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21a7 7 0 0 1 14 0" />
      </> : name === 'mail' ? <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </> : name === 'lock' ? <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
      </> : name === 'check' ? <>
        <path d="m5 12 4 4L19 6" />
      </> : <>
        <path d="m12 19-7-7 7-7" />
        <path d="M5 12h14" />
      </>}
    </svg>
  )
}

const initialDisplayName = (user: User) => {
  const metadataName = user.user_metadata.full_name ?? user.user_metadata.name ?? user.user_metadata.display_name
  return typeof metadataName === 'string' && metadataName.trim()
    ? metadataName.trim()
    : user.email?.split('@')[0] ?? ''
}

const initialsFor = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U'

export default function Profile({ user, onSaved, onCancel }: Props) {
  const [name, setName] = useState(() => initialDisplayName(user))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const displayName = name.trim()
    if (!displayName) {
      setError('Enter a display name.')
      return
    }

    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { data, error: updateError } = await supabase.auth.updateUser({
        data: { ...user.user_metadata, full_name: displayName },
      })
      if (updateError) {
        setError(updateError.message)
        return
      }
      if (!data.user) {
        setError('The profile update did not return a user.')
        return
      }
      onSaved(data.user)
      setMessage('Profile updated.')
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : String(updateError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="profile-page">
      <header className="profile-page-header">
        <div>
          <span className="profile-eyebrow">ACCOUNT</span>
          <h1>Profile settings</h1>
          <p>Manage the personal details shown in your Habit Tracker account.</p>
        </div>
        <button type="button" className="profile-back-button" onClick={onCancel}>
          <ProfileIcon name="arrow-left" />
          <span>Back</span>
        </button>
      </header>

      <div className="profile-page-grid">
        <section className="profile-overview card" aria-label="Profile overview">
          <div className="profile-avatar-large" aria-hidden="true">{initialsFor(name.trim() || initialDisplayName(user))}</div>
          <h2>{name.trim() || initialDisplayName(user)}</h2>
          <p className="profile-overview-email">{user.email || 'No email address'}</p>
          <span className="profile-account-badge">
            <span className="profile-status-dot" />
            Personal account
          </span>
          <div className="profile-overview-divider" />
          <div className="profile-overview-note">
            <span className="profile-note-icon"><ProfileIcon name="lock" /></span>
            <p>Your profile details are private to your account.</p>
          </div>
        </section>

        <form className="profile-form card" onSubmit={submit}>
          <div className="profile-form-heading">
            <span className="profile-heading-icon"><ProfileIcon name="user" /></span>
            <div>
              <h2>Personal information</h2>
              <p>Update how your name appears in the sidebar.</p>
            </div>
          </div>

          <label className="profile-field">
            <span className="profile-field-label">Display name</span>
            <span className="profile-input-wrap">
              <ProfileIcon name="user" />
              <input
                required
                maxLength={80}
                autoComplete="name"
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </span>
            <small>This name is visible only in your account.</small>
          </label>

          <label className="profile-field">
            <span className="profile-field-label">Email address</span>
            <span className="profile-input-wrap profile-input-readonly">
              <ProfileIcon name="mail" />
              <input type="email" autoComplete="email" value={user.email ?? ''} readOnly />
              <span className="profile-readonly-tag">Managed by sign-in</span>
            </span>
          </label>

          {error && <p role="alert" className="profile-feedback profile-feedback-error">{error}</p>}
          {message && <p role="status" className="profile-feedback profile-feedback-success">{message}</p>}

          <div className="profile-form-actions">
            <button type="button" className="profile-cancel-button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button className="primary profile-save-button" disabled={saving}>
              {!saving && <ProfileIcon name="check" />}
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}