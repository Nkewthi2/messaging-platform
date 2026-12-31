import { useEffect, useRef, useState } from "react"
import { applyTheme, defaultTheme, setTheme, type ThemeName } from "../theme"
import { getLocale, setLocale, onLocaleChange, t, type Locale } from "../i18n"
import { logout } from "../features/auth/api"
import { useAuthStore } from "../features/auth/auth.store"
import websocketService from "../features/chat/services/websocket.service"
import { useNavigate } from "react-router-dom"
import { api } from "../services/api/client"
import { LogOut, Settings, ShieldCheck } from "lucide-react"
import ConvoLogo from "./ConvoLogo"
import UserAvatar from "./UserAvatar"
import {
  syncOrResubscribeOnLogin,
  unsubscribeFromPush,
} from "../features/notifications/push.service"

type CurrentUser = {
  id: number
  username: string
  displayName?: string | null
  avatar: string | null
  role?: string
}

export default function Header() {
  const [theme, setThemeState] = useState<ThemeName>(() => {
    try {
      const v = typeof window !== 'undefined' ? localStorage.getItem('theme') : null
      return (v === 'white' || v === 'black') ? (v as ThemeName) : defaultTheme
    } catch {
      return defaultTheme
    }
  })
  const [locale, setLocaleState] = useState<Locale>(getLocale())
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const token = useAuthStore((s) => s.token)
  const setToken = useAuthStore((s) => s.setToken)
  const navigate = useNavigate()

  useEffect(() => {
    applyTheme(theme)
  }, [])

  useEffect(() => {
    const unsub = onLocaleChange((l) => setLocaleState(l))
    return unsub
  }, [])

  useEffect(() => {
    if (!token) {
      setUser(null)
      setMenuOpen(false)
      return
    }

    let mounted = true
    void syncOrResubscribeOnLogin()
    api.get('/users/me')
      .then((resp) => {
        if (!mounted) return
        setUser(resp.data ?? null)
      })
      .catch(() => {
        if (!mounted) return
        setUser(null)
      })

    const handleProfileUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<CurrentUser>
      if (customEvent.detail) {
        setUser(customEvent.detail)
      }
    }

    window.addEventListener('profile-updated', handleProfileUpdated)
    return () => {
      mounted = false
      window.removeEventListener('profile-updated', handleProfileUpdated)
    }
  }, [token])

  useEffect(() => {
    if (!menuOpen) return

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const handleThemeChange = (nextTheme: ThemeName) => {
    setTheme(nextTheme)
    setThemeState(nextTheme)
  }

  const handleLocaleChange = (l: Locale) => {
    setLocale(l)
    setLocaleState(l)
  }

  const handleLogout = async () => {
    setMenuOpen(false)
    try {
      await unsubscribeFromPush({ manual: false })
      await logout()
    } catch (error) {
      console.log(error)
    } finally {
      websocketService.disconnect()
      setToken(null)
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="w-full bg-header border-b border-border flex-none">
      <div className="flex items-center justify-between gap-2 sm:gap-3 w-full px-3 sm:px-6 py-2 sm:py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {token ? (
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label={t('app.title')}
              className="flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <ConvoLogo size={30} />
            </button>
          ) : (
            <ConvoLogo size={30} />
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3">
          {!token ? (
            <>
              <div className="select-wrapper">
                <select
                  value={locale}
                  onChange={(e) => handleLocaleChange(e.target.value as Locale)}
                  className="px-2 py-1.5 pr-7 sm:p-2 sm:pr-8 rounded bg-surface text-text border border-border text-xs sm:text-sm"
                >
                  <option value="vi" className="bg-surface text-text">Tiếng Việt</option>
                  <option value="en" className="bg-surface text-text">English</option>
                </select>
                <span className="arrow text-muted-text" aria-hidden>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>

              <div className="select-wrapper">
                <select
                  value={theme}
                  onChange={(e) => handleThemeChange(e.target.value as ThemeName)}
                  className="px-2 py-1.5 pr-7 sm:p-2 sm:pr-8 rounded bg-surface text-text border border-border text-xs sm:text-sm"
                >
                  {(['white','black'] as ThemeName[]).map((k) => (
                    <option key={k} value={k} className="bg-surface text-text">
                      {t(`theme.${k}` as any)}
                    </option>
                  ))}
                </select>
                <span className="arrow text-muted-text" aria-hidden>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
            </>
          ) : null}

          {token ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-2 p-0.5 sm:p-1 sm:pr-2.5 rounded-full bg-surface border border-border hover:bg-background transition-colors"
              >
                <UserAvatar
                  src={user?.avatar}
                  name={user?.displayName || user?.username}
                  sizeClassName="w-8 h-8"
                  textClassName="text-xs"
                />
                {(user?.displayName || user?.username) && (
                  <span className="text-sm font-medium text-text hidden sm:inline max-w-[120px] truncate">
                    {user?.displayName || user?.username}
                  </span>
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-52 rounded-xl bg-surface border border-border shadow-lg py-1.5 z-50"
                >
                  {(user?.displayName || user?.username) && (
                    <div className="px-3.5 py-2 border-b border-border">
                      <div className="text-sm font-semibold text-text truncate">
                        {user?.displayName || user?.username}
                      </div>
                      {user?.username && (
                        <div className="text-xs text-muted-text truncate">
                          @{user.username}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('/profile')
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-text hover:bg-background transition-colors text-left"
                  >
                    <Settings className="w-4 h-4 text-muted-text" />
                    <span>{t('nav.settings')}</span>
                  </button>

                  {user?.role?.toUpperCase() === 'ADMIN' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        navigate('/admin')
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-text hover:bg-background transition-colors text-left"
                    >
                      <ShieldCheck className="w-4 h-4 text-primary" />
                      <span>{t('nav.admin')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-red-500 hover:bg-background transition-colors text-left"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('auth.logout')}</span>
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
