import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { Habit, Logs } from './lib/habits'
import Login from './pages/Login'
import Today from './pages/Today'
import Habits from './pages/Habits'
import Analysis from './pages/Analysis'
import Profile from './pages/Profile'

const PAGES = ['Today', 'Habits', 'Analysis'] as const
type Page = (typeof PAGES)[number] | 'Profile'
type MenuIconName = 'edit' | 'logout' | 'settings'

function MenuIcon({ name }: { name: MenuIconName }) {
  if (name === 'settings') {
    return (
      <svg className="menu-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M7.068.727c.243-.97 1.62-.97 1.864 0l.071.286a.96.96 0 0 0 1.622.434l.205-.211c.695-.719 1.888-.03 1.613.931l-.08.284a.96.96 0 0 0 1.187 1.187l.283-.081c.96-.275 1.65.918.931 1.613l-.211.205a.96.96 0 0 0 .434 1.622l.286.071c.97.243.97 1.62 0 1.864l-.286.071a.96.96 0 0 0-.434 1.622l.211.205c.719.695.03 1.888-.931 1.613l-.284-.08a.96.96 0 0 0-1.187 1.187l.081.283c.275.96-.918 1.65-1.613.931l-.205-.211a.96.96 0 0 0-1.622.434l-.071.286c-.243.97-1.62.97-1.864 0l-.071-.286a.96.96 0 0 0-1.622-.434l-.205.211c-.695.719-1.888.03-1.613-.931l.08-.284a.96.96 0 0 0-1.186-1.187l-.284.081c-.96.275-1.65-.918-.931-1.613l.211-.205a.96.96 0 0 0-.434-1.622l-.286-.071c-.97-.243-.97-1.62 0-1.864l.286-.071a.96.96 0 0 0 .434-1.622l-.211-.205c-.719-.695-.03-1.888.931-1.613l.284.08a.96.96 0 0 0 1.187-1.186l-.081-.284c-.275-.96.918-1.65 1.613-.931l.205.211a.96.96 0 0 0 1.622-.434zM12.973 8.5H8.25l-2.834 3.779A4.998 4.998 0 0 0 12.973 8.5m0-1a4.998 4.998 0 0 0-7.557-3.779l2.834 3.78zM5.048 3.967l-.087.065zm-.431.355A4.98 4.98 0 0 0 3.002 8c0 1.455.622 2.765 1.615 3.678L7.375 8zm.344 7.646.087.065z" />
      </svg>
    )
  }

  return (
    <svg className="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === 'edit' ? <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
      </> : <>
        <path d="M10 17l5-5-5-5" />
        <path d="M15 12H3" />
        <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
      </>}
    </svg>
  )
}

const profileNameFor = (user: User) => {
  const metadataName = user.user_metadata.full_name ?? user.user_metadata.name ?? user.user_metadata.display_name
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim()
  return user.email?.split('@')[0] || 'My profile'
}

const profileInitialsFor = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U'

const profileAvatarUrlFor = (user: User) => {
  const url = user.user_metadata.avatar_url ?? user.user_metadata.picture
  return typeof url === 'string' && url.trim() ? url.trim() : ''
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [page, setPage] = useState<Page>('Today')
  const [habits, setHabits] = useState<Habit[]>([])
  const [logs, setLogs] = useState<Logs>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const userId = session?.user.id

  useEffect(() => {
    const { data: authListener } = supabase.auth.onAuthStateChange((_authEvent, session) => setSession(session))
    return () => authListener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!profileMenuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileMenuOpen])

  const reload = useCallback(async () => {
    const habitsResult = await supabase.from('habits').select('*').order('sort_order').order('name')
    if (habitsResult.error) return setError(habitsResult.error.message)
    const logsByHabitAndDate: Logs = {}
    for (let rangeStart = 0; ; rangeStart += 1000) {
      const logsResult = await supabase.from('habit_logs').select('*').order('log_date').order('habit_id').range(rangeStart, rangeStart + 999)
      if (logsResult.error) return setError(logsResult.error.message)
      logsResult.data.forEach(log => (logsByHabitAndDate[`${log.habit_id}|${log.log_date}`] = log.value))
      if (logsResult.data.length < 1000) break
    }
    setHabits(habitsResult.data); setLogs(logsByHabitAndDate); setLoading(false); setError('')
  }, [])

  useEffect(() => { setHabits([]); setLogs({}); setLoading(true); if (userId) reload() }, [userId, reload])

  if (!session) return <Login />
  const props = { habits, logs, reload, setLogs, setError }
  const profileName = profileNameFor(session.user)
  const profileAvatarUrl = profileAvatarUrlFor(session.user)
  return (
    <div className="layout d-flex flex-column flex-md-row">
      <nav className="app-sidebar d-flex flex-row flex-md-column">
        <b className="sidebar-brand">Habit Tracker</b>
        {PAGES.map(pageName => <button type="button" key={pageName} className={`sidebar-link${pageName === page ? ' primary' : ''}`} onClick={() => { setPage(pageName); setProfileMenuOpen(false) }}>{pageName}</button>)}
        <div className="sidebar-profile" ref={profileMenuRef}>
          {profileMenuOpen && <div id="sidebar-profile-menu" className="sidebar-profile-menu" role="group" aria-label="Profile options">
            <div className="sidebar-menu-heading">
              <span className="sidebar-avatar sidebar-avatar-small" aria-hidden="true">
                {profileAvatarUrl ? <img src={profileAvatarUrl} alt="" /> : profileInitialsFor(profileName)}
              </span>
              <span className="sidebar-menu-user">
                <strong>{profileName}</strong>
                <small>Account</small>
              </span>
            </div>
            <div className="sidebar-menu-divider" />
            <button type="button" onClick={() => { setPage('Profile'); setProfileMenuOpen(false) }}>
              <MenuIcon name="edit" />
              <span>Edit profile</span>
            </button>
            <button type="button" className="sidebar-menu-signout" onClick={async () => {
              const { error: signOutError } = await supabase.auth.signOut()
              if (signOutError) { setError(signOutError.message); return }
              setProfileMenuOpen(false)
            }}>
              <MenuIcon name="logout" />
              <span>Sign out</span>
            </button>
          </div>}
          <button
            type="button"
            className={`sidebar-profile-controls${profileMenuOpen ? ' is-active' : ''}`}
            aria-label={`Profile options for ${profileName}`}
            title="Profile options"
            aria-expanded={profileMenuOpen}
            aria-haspopup="true"
            aria-controls="sidebar-profile-menu"
            onClick={() => setProfileMenuOpen(isOpen => !isOpen)}
          >
            <span className="sidebar-avatar" aria-hidden="true">
              {profileAvatarUrl ? <img src={profileAvatarUrl} alt="" /> : profileInitialsFor(profileName)}
            </span>
            <span className="sidebar-profile-copy">
              <span className="sidebar-profile-name">{profileName}</span>
              <small>Personal account</small>
            </span>
            <MenuIcon name="settings" />
          </button>
        </div>
      </nav>
      <main>
        {error && <p role="alert" className="error">{error}</p>}
        {loading ? <p>Loading…</p> : page === 'Profile'
          ? <Profile
            user={session.user}
            onSaved={updatedUser => setSession(currentSession => currentSession ? { ...currentSession, user: updatedUser } : currentSession)}
            onCancel={() => setPage('Today')}
          />
          : page === 'Today' ? <Today {...props} /> : page === 'Habits' ? <Habits {...props} /> : <Analysis {...props} />}
      </main>
    </div>
  )
}

export type PageProps = { habits: Habit[]; logs: Logs; reload: () => Promise<void>; setLogs: Dispatch<SetStateAction<Logs>>; setError: (message: string) => void }
