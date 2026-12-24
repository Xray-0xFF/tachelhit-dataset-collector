import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'
import { CatalogGate, Layout } from './components/Layout'
import { CatalogProvider } from './lib/catalog'
import { I18nProvider } from './lib/i18n'
import { isConfigured } from './lib/supabase'
import { CatalogPage } from './pages/Catalog'
import { ContributePage } from './pages/Contribute'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'
import { Policy } from './pages/Policy'
import { TopicPage } from './pages/Topic'
import { Withdraw } from './pages/Withdraw'

// Loaded only when someone opens /admin, so contributors never download it.
const AdminApp = lazy(() => import('./admin/AdminApp'))

const gate = (page: React.ReactNode) => <CatalogGate>{page}</CatalogGate>

function App() {
  if (!isConfigured) {
    return (
      <main dir="ltr" lang="en" className="mx-auto max-w-xl p-8">
        <h1 className="mb-3 text-xl">Supabase is not configured</h1>
        <p>Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild. See .env.example and the README.</p>
      </main>
    )
  }
  return (
    <I18nProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/admin/*" element={<AdminApp />} />
            <Route element={<CatalogProvider><Layout /></CatalogProvider>}>
              <Route index element={gate(<Home />)} />
              <Route path="catalog" element={gate(<CatalogPage />)} />
              <Route path="catalog/:topicId" element={gate(<TopicPage />)} />
              <Route path="catalog/:topicId/:type" element={gate(<ContributePage />)} />
              <Route path="translate" element={gate(<ContributePage />)} />
              <Route path="data-use" element={<Policy />} />
              <Route path="withdraw" element={<Withdraw />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </I18nProvider>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
