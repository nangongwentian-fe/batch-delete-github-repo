import { useCallback, useMemo, useState } from 'react'
import './App.css'

type Repository = {
  id: number
  name: string
  description: string | null
  html_url: string
  full_name: string
}

const PER_PAGE = 100

const buildHeaders = (token: string) => {
  const headers: HeadersInit = {
    Accept: 'application/vnd.github+json',
  }
  if (token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`
  }
  return headers
}

function App() {
  const [token, setToken] = useState('')
  const [repos, setRepos] = useState<Repository[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const selectedCount = selectedIds.size
  const allSelected = repos.length > 0 && selectedCount === repos.length

  const fetchAllRepositories = useCallback(async () => {
    if (!token.trim()) {
      setError('请先填写 GitHub Token（需要 delete_repo 权限）')
      return
    }
    setLoading(true)
    setDeleting(false)
    setError(null)
    setStatus(null)

    try {
      const aggregated: Repository[] = []
      let page = 1
      // 按页拉取直到没有更多仓库
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const response = await fetch(
          `https://api.github.com/user/repos?per_page=${PER_PAGE}&page=${page}`,
          {
            headers: buildHeaders(token),
          },
        )

        if (!response.ok) {
          if (response.status === 401) {
            throw new Error('认证失败，请确认 Token 是否正确且未过期')
          }
          const { message } = await response.json()
          throw new Error(message || '获取仓库列表失败')
        }

        const pageData: Repository[] = await response.json()
        aggregated.push(...pageData)
        if (pageData.length < PER_PAGE) {
          break
        }
        page += 1
      }

      setRepos(aggregated)
      setSelectedIds(new Set())
      setStatus(`已加载 ${aggregated.length} 个仓库`)
    } catch (fetchError) {
      const message =
        fetchError instanceof Error
          ? fetchError.message
          : '获取仓库列表失败，请稍后重试'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [token])

  const toggleRepoSelection = useCallback((repoId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(repoId)) {
        next.delete(repoId)
      } else {
        next.add(repoId)
      }
      return next
    })
  }, [])

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (repos.length === 0) {
        return prev
      }
      if (prev.size === repos.length) {
        return new Set()
      }
      return new Set(repos.map((repo) => repo.id))
    })
  }, [repos])

  const handleDelete = useCallback(async () => {
    if (selectedIds.size === 0) {
      return
    }
    const repoNames = repos
      .filter((repo) => selectedIds.has(repo.id))
      .map((repo) => repo.full_name)

    const confirmed = window.confirm(
      `确定要删除以下 ${repoNames.length} 个仓库吗？\n\n${repoNames.join('\n')}`,
    )
    if (!confirmed) {
      return
    }

    setDeleting(true)
    setError(null)
    setStatus(null)

    const failed: Array<{ repo: Repository; error: string }> = []
    const succeededIds: number[] = []

    for (const repo of repos) {
      if (!selectedIds.has(repo.id)) continue
      try {
        const response = await fetch(
          `https://api.github.com/repos/${repo.full_name}`,
          {
            method: 'DELETE',
            headers: buildHeaders(token),
          },
        )
        if (response.status === 204) {
          succeededIds.push(repo.id)
          continue
        }
        if (response.status === 202) {
          succeededIds.push(repo.id)
          continue
        }
        const payload = await response.json().catch(() => ({}))
        const message = payload?.message ?? '删除失败'
        failed.push({ repo, error: message })
      } catch (deleteError) {
        const message =
          deleteError instanceof Error
            ? deleteError.message
            : '删除失败'
        failed.push({ repo, error: message })
      }
    }

    if (succeededIds.length > 0) {
      const succeededSet = new Set(succeededIds)
      setRepos((prev) => prev.filter((repo) => !succeededSet.has(repo.id)))
      setSelectedIds(new Set())
      setStatus(`成功删除 ${succeededIds.length} 个仓库`)
    }

    if (failed.length > 0) {
      const errorMessage = failed
        .map((item) => `${item.repo.full_name}: ${item.error}`)
        .join('\n')
      setError(
        `以下仓库删除失败，请检查权限或稍后重试：\n${errorMessage}`,
      )
    }

    setDeleting(false)
  }, [repos, selectedIds, token])

  const sortedRepos = useMemo(
    () =>
      [...repos].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true })),
    [repos],
  )

  return (
    <div className="app">
      <header className="section">
        <h1 className="section-title">GitHub 仓库批量删除助手</h1>
        <p>
          使用前请准备具备 <code>delete_repo</code> 权限的 GitHub Token。Token
          仅保存在浏览器内存中，离开页面即失效。
        </p>
        <div className="field-group">
          <label htmlFor="token">GitHub Token</label>
          <input
            id="token"
            type="password"
            className="token-input"
            placeholder="输入个人访问令牌"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="actions">
          <button
            className="primary"
            type="button"
            onClick={fetchAllRepositories}
            disabled={loading || deleting || !token.trim()}
          >
            {loading ? '加载中…' : '加载我的仓库'}
          </button>
          <button
            className="primary"
            type="button"
            onClick={handleDelete}
            disabled={deleting || loading || selectedIds.size === 0}
          >
            {deleting ? '正在删除…' : `删除选中仓库 (${selectedIds.size})`}
          </button>
        </div>
        <div className="status-bar">
          {status && <div className="status">{status}</div>}
          {error && (
            <div className="status error">
              {error.split('\n').map((line) => (
                <span key={line}>
                  {line}
                  <br />
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      <section className="section">
        <div className="selection-controls">
          <strong>仓库列表</strong>
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              disabled={repos.length === 0}
            />
            全选
          </label>
        </div>

        {loading && repos.length === 0 ? (
          <div className="empty-state">正在加载仓库，请稍候…</div>
        ) : sortedRepos.length === 0 ? (
          <div className="empty-state">
            暂无仓库数据。请填写 Token 并点击“加载我的仓库”。
          </div>
        ) : (
          <div className="repo-list">
            {sortedRepos.map((repo) => (
              <article key={repo.id} className="repo-card">
                <div className="repo-header">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(repo.id)}
                    onChange={() => toggleRepoSelection(repo.id)}
                  />
                  <a
                    className="repo-name"
                    href={repo.html_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {repo.name}
                  </a>
                </div>
                <p className="repo-description">
                  {repo.description || '这个仓库没有填写描述。'}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

export default App
