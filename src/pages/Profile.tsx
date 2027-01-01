import { useEffect, useRef, useState } from 'react'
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

const avatarUrlFor = (user: User) => {
  const url = user.user_metadata.avatar_url ?? user.user_metadata.picture
  return typeof url === 'string' && url.trim() ? url.trim() : ''
}

export default function Profile({ user, onSaved, onCancel }: Props) {
  const [name, setName] = useState(() => initialDisplayName(user))
  const [avatarUrl, setAvatarUrl] = useState(() => avatarUrlFor(user))
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [objectUrl, setObjectUrl] = useState('')

  useEffect(() => () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }, [objectUrl])

  const choosePhoto = (file: File | undefined) => {
    if (!file) return
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowedTypes.includes(file.type)) {
      setError('Choose an image file.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('The photo must be smaller than 5 MB.')
      return
    }
    setError('')
    setMessage('')
    setSelectedFile(file)
    setRemoveAvatar(false)
    setObjectUrl(currentUrl => {
      if (currentUrl) URL.revokeObjectURL(currentUrl)
      return URL.createObjectURL(file)
    })
  }

  const removePhoto = () => {
    setSelectedFile(null)
    setAvatarUrl('')
    setRemoveAvatar(true)
    setObjectUrl('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    setError('')
    setMessage('')
  }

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
      let nextAvatarUrl = removeAvatar ? '' : avatarUrl

      if (selectedFile) {
        const extension = selectedFile.name.split('.').pop()?.toLowerCase() || 'jpg'
        const path = `${user.id}/avatar.${extension}`
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(path, selectedFile, { cacheControl: '3600', upsert: true, contentType: selectedFile.type })
        if (uploadError) {
          setError(uploadError.message)
          return
        }
        const { data: publicUrl } = supabase.storage.from('avatars').getPublicUrl(path)
        nextAvatarUrl = `${publicUrl.publicUrl}?t=${Date.now()}`
      } else if (removeAvatar) {
        await supabase.storage.from('avatars').remove([`${user.id}/avatar.jpg`, `${user.id}/avatar.jpeg`, `${user.id}/avatar.png`, `${user.id}/avatar.webp`, `${user.id}/avatar.gif`])
      }

      const { data, error: updateError } = await supabase.auth.updateUser({
        data: { ...user.user_metadata, full_name: displayName, avatar_url: nextAvatarUrl },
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
          <div className="profile-avatar-large" aria-label="Profile photo">
            {(objectUrl || avatarUrl) ? (
              <img src={objectUrl || avatarUrl} alt="" />
            ) : (
              <span aria-hidden="true">{initialsFor(name.trim() || initialDisplayName(user))}</span>
            )}
          </div>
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

          <label className="profile-field profile-photo-field">
            <span className="profile-field-label">Profile photo</span>
            <span className="profile-photo-row">
              <span className="profile-photo-preview">
                {(objectUrl || avatarUrl) ? <img src={objectUrl || avatarUrl} alt="" /> : <span>{initialsFor(name.trim() || initialDisplayName(user))}</span>}
              </span>
              <span className="profile-photo-actions">
                <input
                  ref={fileInputRef}
                  className="profile-file-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={event => choosePhoto(event.target.files?.[0])}
                />
                <button type="button" className="profile-photo-button" onClick={() => fileInputRef.current?.click()} disabled={saving}>
                  {avatarUrl || objectUrl ? 'Change photo' : 'Upload photo'}
                </button>
                {(avatarUrl || objectUrl) && (
                  <button type="button" className="profile-photo-remove" onClick={removePhoto} disabled={saving}>Remove</button>
                )}
              </span>
            </span>
            <small>JPG, PNG, WebP or GIF. Maximum 5 MB.</small>
          </label>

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