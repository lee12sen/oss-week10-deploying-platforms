import './App.css'

const isPreview = window.location.pathname.includes('/pr-preview/')
const commit = (import.meta.env.VITE_COMMIT_SHA || 'local').slice(0, 7)

function App() {
  return (
    <main style={{ padding: 40, fontFamily: 'sans-serif' }}>
      <h1>OSS Week10 – Deploying Platforms(프리뷰 확인)</h1>
      <p>
        환경: <strong>{isPreview ? 'PR Preview' : 'Production'}</strong>
      </p>
      <p>
        커밋: <code>{commit}</code>
      </p>
      <p>빌드 시각: {import.meta.env.VITE_BUILD_TIME || '-'}</p>
    </main>
  )
}

export default App