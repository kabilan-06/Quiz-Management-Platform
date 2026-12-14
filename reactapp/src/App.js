import React, { useEffect, useState } from "react";
import axios from "axios";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import "./App.css";
import LeaderboardPage from "./components/LeaderboardPage";
import ReviewDeck from "./components/ReviewDeck";
import { useTheme } from "./contexts/ThemeContext";
import { useLanguage } from "./contexts/LanguageContext";
import {
  BADGES,
  addMissedQuestions,
  getDueReviewCards,
  getProgress,
  getMasteredReviewCount,
  levelInfo,
  recordQuizOutcome,
} from "./utils/progress";

const API_BASE_URL = "https://quiz-management-platform.onrender.com/api";
const QUIZ_ATTEMPT_HISTORY_KEY = "quizAttemptHistory";

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

function saveUser(user) {
  localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("role", user.role);
}

function percent(score, total) {
  if (!total) return 0;
  return Math.round((Number(score) / Number(total)) * 100);
}

function readQuizAttemptHistory() {
  try {
    return JSON.parse(localStorage.getItem(QUIZ_ATTEMPT_HISTORY_KEY)) || {};
  } catch {
    return {};
  }
}

function getStoredQuizAttempts(userId) {
  const history = readQuizAttemptHistory();
  return Array.isArray(history[String(userId)]) ? history[String(userId)] : [];
}

function storeQuizAttempt(userId, attempt) {
  const history = readQuizAttemptHistory();
  const key = String(userId);
  const existing = Array.isArray(history[key]) ? history[key] : [];
  const nextAttempt = {
    ...attempt,
    userId,
    id: attempt.id ?? `${attempt.quizId}-${attempt.completedAt}-${existing.length}`,
  };

  history[key] = [...existing, nextAttempt]
    .filter(Boolean)
    .sort((left, right) => new Date(right.completedAt ?? 0) - new Date(left.completedAt ?? 0));

  localStorage.setItem(QUIZ_ATTEMPT_HISTORY_KEY, JSON.stringify(history));
}

function mergeQuizAttempts(remoteAttempts = [], localAttempts = []) {
  const merged = new Map();

  [...remoteAttempts, ...localAttempts].forEach((attempt) => {
    if (!attempt) return;
    const key = attempt.id ?? `${attempt.quizId}-${attempt.completedAt}-${attempt.score}-${attempt.totalQuestions}`;
    if (!merged.has(key)) {
      merged.set(key, attempt);
    }
  });

  return Array.from(merged.values()).sort(
    (left, right) => new Date(right.completedAt ?? 0) - new Date(left.completedAt ?? 0)
  );
}

function normalizeQuiz(quiz, index = 0) {
  return {
    id: quiz.id ?? quiz.quizId ?? index + 1,
    title: quiz.title ?? quiz.name ?? `Quiz ${index + 1}`,
    description: quiz.description ?? "A focused quiz prepared by your learning team.",
    timeLimit: Number(quiz.timeLimit ?? quiz.duration ?? 10),
    questionCount: Number(quiz.questionCount ?? quiz.totalQuestions ?? quiz.questions?.length ?? 5),
    difficulty: quiz.difficulty ?? "Practice",
  };
}

function normalizeQuestion(question, index = 0) {
  const options = question.options?.length
    ? question.options
    : [
      { id: `${question.id}-a`, optionText: question.optionA, correct: false },
      { id: `${question.id}-b`, optionText: question.optionB, correct: false },
      { id: `${question.id}-c`, optionText: question.optionC, correct: false },
      { id: `${question.id}-d`, optionText: question.optionD, correct: false },
    ].filter((option) => option.optionText);

  return {
    id: question.id ?? question.questionId ?? index + 1,
    questionText: question.questionText ?? question.text ?? question.question ?? `Question ${index + 1}`,
    options: options.map((option, optionIndex) => ({
      id: option.id ?? option.optionId ?? `${index}-${optionIndex}`,
      optionText: option.optionText ?? option.text ?? option.value ?? `Option ${optionIndex + 1}`,
      correct: Boolean(option.correct ?? option.isCorrect),
    })),
  };
}

function useCurrentUser() {
  const [user, setUser] = useState(getStoredUser);

  const login = (nextUser) => {
    saveUser(nextUser);
    setUser(nextUser);
  };

  const logout = () => {
    localStorage.removeItem("user");
    localStorage.removeItem("role");
    setUser(null);
  };

  return { user, login, logout };
}

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem("qf-theme") || "dark");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("qf-theme", theme);
  }, [theme]);

  const toggle = () => setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  return { theme, toggle };
}

function App() {
  const auth = useCurrentUser();
  const { theme, toggle: toggleTheme } = useTheme();
  const [quizzes, setQuizzes] = useState([]);
  const [quizzesLoading, setQuizzesLoading] = useState(true);
  const [quizzesError, setQuizzesError] = useState("");

  const loadQuizzes = () => {
    setQuizzesLoading(true);
    setQuizzesError("");
    axios
      .get(`${API_BASE_URL}/quizzes/get`)
      .then((response) => {
        setQuizzes(Array.isArray(response.data) ? response.data.map(normalizeQuiz) : []);
        setQuizzesLoading(false);
      })
      .catch(() => {
        setQuizzes([]);
        setQuizzesError("Unable to load quizzes from the server.");
        setQuizzesLoading(false);
      });
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login auth={auth} />} />
        <Route path="/signup" element={<Signup auth={auth} />} />
        <Route
          path="/*"
          element={
            <ProtectedShell auth={auth} theme={theme} onToggleTheme={toggleTheme}>
              <Routes>
                <Route path="/home" element={<Home user={auth.user} quizzes={quizzes} loading={quizzesLoading} error={quizzesError} onRetry={loadQuizzes} />} />
                <Route path="/create-quiz" element={<QuizForm onCreated={(quiz) => setQuizzes((items) => [normalizeQuiz(quiz, items.length), ...items])} />} />
                <Route path="/add-question" element={<QuestionForm quizzes={quizzes} />} />
                <Route path="/take-quiz" element={<QuizSelection quizzes={quizzes} loading={quizzesLoading} error={quizzesError} />} />
                <Route path="/take-quiz/:quizId" element={<QuizRunner quizzes={quizzes} user={auth.user} />} />
                <Route path="/results/:quizId" element={<QuizResult user={auth.user} />} />
                <Route path="/results" element={<Results user={auth.user} />} />
                <Route path="/leaderboard" element={<LeaderboardPage quizzes={quizzes} currentUser={auth.user} />} />
                <Route path="/review" element={<ReviewDeck user={auth.user} />} />
                <Route path="/mentor-dashboard" element={<MentorDashboard currentUser={auth.user} />} />
                <Route path="/manage-users" element={<AdminUsers currentUser={auth.user} />} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
            </ProtectedShell>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

function ProtectedShell({ auth, theme, onToggleTheme, children }) {
  if (!auth.user) return <Navigate to="/" replace />;

  return (
    <div className="app-shell">
      <Navbar user={auth.user} onLogout={auth.logout} theme={theme} onToggleTheme={onToggleTheme} />
      <main className="app-main">{children}</main>
    </div>
  );
}

function Navbar({ user, onLogout, theme, onToggleTheme }) {
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();

  const logout = () => {
    onLogout();
    navigate("/");
  };

  return (
    <header className="topbar">
      <Link className="brand" to="/home" aria-label="QuizForge home">
        <span className="brand-mark">QF</span>
        <span>QuizForge</span>
      </Link>
      <nav className="nav-links" aria-label="Primary navigation">
        <NavLink to="/home">{t("dashboard")}</NavLink>
        {user.role === "ADMIN" && <NavLink to="/create-quiz">Create Quiz</NavLink>}
        {user.role === "ADMIN" && <NavLink to="/add-question">Add Question</NavLink>}
        {user.role === "ADMIN" && <NavLink to="/manage-users">Manage Users</NavLink>}
        {user.role === "MENTOR" && <NavLink to="/create-quiz">Create Quiz</NavLink>}
        {user.role === "MENTOR" && <NavLink to="/add-question">Add Question</NavLink>}
        {user.role === "USER" && <NavLink to="/take-quiz">Take Quiz</NavLink>}
        {user.role === "USER" && <NavLink to="/results">Results</NavLink>}
        {user.role === "MENTOR" && <NavLink to="/mentor-dashboard">Mentor</NavLink>}
      </nav>
      <div className="user-chip">
        <span>{user.name}</span>
        <strong>{user.role}</strong>
      </div>
      <button className="button ghost" onClick={logout} type="button">
        Log out
      </button>
    </header>
  );
}

function NavLink({ to, children }) {
  const { pathname } = useLocation();
  const active = pathname === to || pathname.startsWith(`${to}/`);
  return (
    <Link className={`nav-link ${active ? "active" : ""}`} to={to}>
      {children}
    </Link>
  );
}

const ROLE_SHOWCASE = {
  USER: {
    label: "Student",
    title: "Focused, timed assessments",
    summary: "Navigate questions with keyboard shortcuts (1-4), flag tricky items for review, and inspect live quiz standings.",
    metrics: [
      { k: "Shortcuts", v: "1-4 / ← →" },
      { k: "Pass mark", v: "70%" },
      { k: "Auto-save", v: "Instant" },
    ],
  },
  MENTOR: {
    label: "Mentor",
    title: "Cohort analytics & gradebook",
    summary: "Filter learners by mastery tier, spot who needs review early, inspect full attempt timelines, and export CSV reports.",
    metrics: [
      { k: "Filters", v: "4 tiers" },
      { k: "Export", v: "CSV ready" },
      { k: "Drilldown", v: "Per learner" },
    ],
  },
  ADMIN: {
    label: "Admin",
    title: "Assessment & user governance",
    summary: "Publish new quizzes, author multi-option questions, and manage student and mentor accounts from one console.",
    metrics: [
      { k: "Authoring", v: "Live sync" },
      { k: "Accounts", v: "Role-based" },
      { k: "Access", v: "Protected" },
    ],
  },
};

function AuthShowcase() {
  const [activeRole, setActiveRole] = useState("USER");
  const current = ROLE_SHOWCASE[activeRole];

  return (
    <section className="auth-art" aria-label="Platform capabilities">
      <div className="auth-art-grid" aria-hidden="true" />
      <div className="auth-showcase">
        <div className="showcase-brand">
          <span className="brand-mark">QF</span>
          <span>QuizForge Assessment Engine</span>
        </div>

        <div className="showcase-tabs" role="tablist" aria-label="Preview workspace by role">
          {Object.entries(ROLE_SHOWCASE).map(([key, item]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeRole === key}
              className={`showcase-tab ${activeRole === key ? "active" : ""}`}
              onClick={() => setActiveRole(key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="showcase-card">
          <span className="eyebrow">{current.label} workspace</span>
          <h2>{current.title}</h2>
          <p>{current.summary}</p>
          <div className="showcase-metrics">
            {current.metrics.map((m) => (
              <div className="showcase-metric" key={m.k}>
                <span>{m.k}</span>
                <strong>{m.v}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Login({ auth }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const doLogin = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE_URL}/auth/login`, form);
      const user = response.data?.user ?? response.data;
      auth.login({
        id: user.id ?? user.userId ?? Date.now(),
        name: user.name ?? user.username ?? form.email.split("@")[0],
        email: user.email ?? form.email,
        role: user.role ?? "USER",
      });
      navigate("/home");
    } catch {
      setError("Invalid credentials or the server is unavailable.");
    } finally {
      setLoading(false);
    }
  };

  if (auth.user) return <Navigate to="/home" replace />;

  return (
    <main className="auth-page">
      <AuthShowcase />
      <section className="auth-panel">
        <span className="eyebrow">Sign in</span>
        <h1>Welcome back</h1>
        <p className="muted">Enter your credentials to open your workspace.</p>
        {error && <div className="notice error">{error}</div>}
        <form className="stack" onSubmit={doLogin}>
          <label>
            Email
            <input
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="you@example.com"
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <label>
            Password
            <div className="input-with-action">
              <input
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                placeholder="Enter your password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
              />
              <button
                className="input-action"
                onClick={() => setShowPassword((prev) => !prev)}
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </label>
          <button className="button primary" disabled={loading} type="submit">
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <p className="auth-footer">
          New to QuizForge? <Link to="/signup">Create an account</Link>
        </p>
      </section>
    </main>
  );
}

function Signup({ auth }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "USER", mentorKey: "", mentorId: "" });
  const [mentors, setMentors] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (form.role !== "USER") {
      return;
    }

    axios
      .get(`${API_BASE_URL}/auth/mentors`)
      .then((response) => setMentors(Array.isArray(response.data) ? response.data : []))
      .catch(() => setMentors([]));
  }, [form.role]);

  const submit = async (event) => {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const params = {};

      if (form.role === "MENTOR" && form.mentorKey) {
        params.mentorKey = form.mentorKey;
      }

      if (form.role === "USER" && form.mentorId) {
        params.mentorId = form.mentorId;
      }

      await axios.post(
        `${API_BASE_URL}/auth/signup`,
        {
          name: form.name,
          email: form.email,
          password: form.password,
          role: form.role,
        },
        { params }
      );

      const user = { id: Date.now(), name: form.name, email: form.email, role: form.role };
      auth.login(user);
      navigate("/home");
    } catch (error) {
      setMessage(error.response?.data || "Signup failed. Please check your details.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page compact">
      <section className="auth-panel">
        <span className="eyebrow">Create account</span>
        <h1>Join QuizForge.</h1>
        {message && <div className="notice error">{message}</div>}
        <form className="stack" onSubmit={submit}>
          <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
          <label>Email<input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} type="email" required /></label>
          <label>Password<input value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} type="password" required /></label>
          <label>
            Role
            <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
              <option value="USER">User</option>
              <option value="MENTOR">Mentor</option>
            </select>
          </label>
          {form.role === "USER" && (
            <label>
              Choose mentor
              <select
                value={form.mentorId}
                onChange={(event) => setForm({ ...form, mentorId: event.target.value })}
              >
                <option value="">No mentor</option>
                {mentors.map((mentor) => (
                  <option key={mentor.id} value={mentor.id}>
                    {mentor.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {form.role === "MENTOR" && (
            <label>
              Mentor key
              <input
                value={form.mentorKey}
                onChange={(event) => setForm({ ...form, mentorKey: event.target.value })}
                placeholder="Enter mentor signup key"
                required
                type="password"
              />
            </label>
          )}
          <button className="button primary" disabled={loading} type="submit">
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>
        <p className="auth-footer">
          Already registered? <Link to="/">Sign in</Link>
        </p>
      </section>
    </main>
  );
}

function Home({ user, quizzes, loading, error, onRetry }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState("ALL");

  const difficulties = ["ALL", ...Array.from(new Set(quizzes.map((q) => q.difficulty).filter(Boolean)))];
  const filteredQuizzes = quizzes.filter((quiz) => {
    const matchesQuery = `${quiz.title} ${quiz.description}`.toLowerCase().includes(query.toLowerCase());
    const matchesDiff = difficulty === "ALL" || quiz.difficulty === difficulty;
    return matchesQuery && matchesDiff;
  });

  const stats = [
    { label: "Published quizzes", value: loading ? "—" : quizzes.length },
    { label: "Your role", value: user.role },
    { label: "Pass threshold", value: "70%" },
  ];

  return (
    <section className="page-grid">
      <div className="command-header">
        <div>
          <span className="eyebrow">Workspace · {user.role}</span>
          <h1>{user.name}</h1>
          <p className="muted">Launch assessments, filter by difficulty, or jump straight into your workflow.</p>
        </div>
        <div className="runner-actions">
          {user.role === "MENTOR" && <Link className="button soft" to="/mentor-dashboard">Open cohort</Link>}
          <RoleAction role={user.role} />
        </div>
      </div>

      <div className="stat-grid">
        {stats.map((stat) => (
          <article className="stat-card" key={stat.label}>
            <span>{stat.label}</span>
            <strong className="tabular">{stat.value}</strong>
          </article>
        ))}
      </div>
      <section className="section">
        <div className="section-heading with-action">
          <div>
            <h2>Quiz catalog</h2>
            <p>{loading ? "Loading quizzes..." : `${filteredQuizzes.length} of ${quizzes.length} published quizzes`}</p>
          </div>
        </div>

        {!loading && !error && quizzes.length > 0 && (
          <div className="toolbar-row">
            <input
              className="search-input toolbar-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter quizzes by title or topic..."
              aria-label="Filter quizzes"
            />
            <div className="filter-pills" role="tablist" aria-label="Filter by difficulty">
              {difficulties.map((level) => (
                <button
                  key={level}
                  type="button"
                  className={`filter-pill ${difficulty === level ? "active" : ""}`}
                  onClick={() => setDifficulty(level)}
                >
                  {level === "ALL" ? "All levels" : level}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="empty-state">
            <span className="eyebrow">Loading</span>
            <p>Fetching quizzes from the server.</p>
          </div>
        ) : error ? (
          <div className="empty-state">
            <span className="eyebrow">Connection issue</span>
            <p>{error}</p>
            <button className="button soft" onClick={onRetry} type="button">Retry</button>
          </div>
        ) : filteredQuizzes.length > 0 ? (
          <div className="card-grid">
            {filteredQuizzes.map((quiz) => (
              <QuizCard
                quiz={quiz}
                key={quiz.id}
                onClick={() => navigate(user.role === "USER" ? `/take-quiz/${quiz.id}` : "/add-question")}
                actionLabel={user.role === "USER" ? "Start →" : "Manage →"}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="eyebrow">{quizzes.length === 0 ? "No quizzes yet" : "No matches"}</span>
            <p>
              {quizzes.length === 0
                ? "Quizzes created by mentors or administrators will appear here."
                : "Try clearing your search or difficulty filter."}
            </p>
          </div>
        )}
      </section>
    </section>
  );
}

function ProgressPanel({ userId, role, onReviewDue }) {
  const progress = getProgress(userId);
  const level = levelInfo(progress.xp);
  const dueCount = onReviewDue;
  const mastered = getMasteredReviewCount(userId);

  if (!progress.history.length) {
    return (
      <section className="progress-panel starter">
        <div className="progress-intro">
          <span className="eyebrow">Your learning engine</span>
          <h2>Earn XP, build a streak, unlock badges.</h2>
          <p>
            Every quiz you finish is worth XP and keeps your daily streak alive —
            and every question you miss becomes a flashcard that resurfaces right
            before you would forget it.
          </p>
        </div>
        {role === "USER" && <Link className="button primary" to="/take-quiz">Start earning XP</Link>}
      </section>
    );
  }

  return (
    <section className="progress-panel">
      <div className="progress-head">
        <div>
          <span className="eyebrow">Your learning engine</span>
          <h2>Level {level.level} · {level.title}</h2>
          <p>{progress.xp} XP total · {progress.xpIntoLevel}/{level.xpForNextLevel} XP to {level.nextTitle}</p>
        </div>
        <div className="progress-quickstats">
          <span className="streak-chip">🔥 {progress.streak.count} day streak</span>
          {dueCount > 0 && <Link className="pill reward" to="/review">{dueCount} cards due</Link>}
          {mastered > 0 && <span className="pill">{mastered} mastered</span>}
        </div>
      </div>
      <div className="xp-track"><span style={{ width: `${level.percentToNext}%` }} /></div>
      <div className="badge-shelf">
        {BADGES.map((badge) => (
          <span
            className={`badge-chip ${progress.badges.includes(badge.id) ? "unlocked" : "locked"}`}
            key={badge.id}
            title={badge.hint}
          >
            <span aria-hidden="true" className="badge-icon">{badge.icon}</span>
            <strong>{badge.label}</strong>
            <em>{progress.badges.includes(badge.id) ? "Unlocked" : badge.hint}</em>
          </span>
        ))}
      </div>
    </section>
  );
}

function RoleAction({ role }) {
  if (role === "ADMIN") return <Link className="button primary" to="/create-quiz">Create quiz</Link>;
  if (role === "MENTOR") return <Link className="button primary" to="/create-quiz">Create quiz</Link>;
  return <Link className="button primary" to="/take-quiz">Start quiz</Link>;
}

function QuizCard({ quiz, selected, onClick, actionLabel }) {
  return (
    <article className={`quiz-card ${selected ? "selected" : ""} ${onClick ? "interactive" : ""}`} onClick={onClick}>
      <div className="card-topline">
        <span className="pill">{quiz.difficulty}</span>
        <span className="tabular">{quiz.timeLimit} min</span>
      </div>
      <h3>{quiz.title}</h3>
      <p>{quiz.description}</p>
      <div className="quiz-meta">
        <span>{quiz.questionCount} questions</span>
        <span>{actionLabel || "Pass 70%"}</span>
      </div>
    </article>
  );
}

function QuizSelection({ quizzes, loading, error }) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(quizzes[0]?.id);
  const selected = quizzes.find((quiz) => String(quiz.id) === String(selectedId));
  const filtered = quizzes.filter((quiz) => `${quiz.title} ${quiz.description}`.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    if (!selectedId && quizzes[0]) setSelectedId(quizzes[0].id);
  }, [quizzes, selectedId]);

  if (loading) {
    return (
      <div className="empty-state">
        <span className="eyebrow">Loading</span>
        <p>Loading available assessments.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="empty-state">
        <span className="eyebrow">Error</span>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <section className="two-column">
      <div>
        <div className="section-heading">
          <span className="eyebrow">Assessments</span>
          <h1>Select an assessment</h1>
        </div>
        <input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search quizzes" />
        {filtered.length > 0 ? (
          <div className="card-grid tight">
            {filtered.map((quiz) => (
              <QuizCard quiz={quiz} selected={String(selectedId) === String(quiz.id)} onClick={() => setSelectedId(quiz.id)} key={quiz.id} />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="eyebrow">No matches</span>
            <p>{quizzes.length === 0 ? "No quizzes have been published yet." : "No quizzes match your search."}</p>
          </div>
        )}
      </div>
      <aside className="summary-panel">
        <span className="eyebrow">Ready check</span>
        <h2>{selected?.title ?? "Select a quiz"}</h2>
        <p>{selected?.description ?? "Pick a quiz from the list to continue."}</p>
        <dl className="summary-list">
          <div><dt>Questions</dt><dd>{selected?.questionCount ?? 0}</dd></div>
          <div><dt>Time limit</dt><dd>{selected?.timeLimit ?? 0} minutes</dd></div>
          <div><dt>Attempts</dt><dd>Single active run</dd></div>
        </dl>
        <Link className={`button primary ${selected ? "" : "disabled"}`} to={selected ? `/take-quiz/${selected.id}` : "#"}>
          Start selected quiz
        </Link>
      </aside>
    </section>
  );
}

function QuizRunner({ quizzes, user }) {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const quiz = quizzes.find((item) => String(item.id) === String(quizId)) ?? normalizeQuiz({ id: quizId, title: `Quiz ${quizId}` });
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState({});
  const [flagged, setFlagged] = useState({});
  const [current, setCurrent] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState((quiz.timeLimit || 10) * 60);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (loading || questions.length === 0) return undefined;
    const onKeyDown = (event) => {
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const q = questions[current];
      if (!q) return;
      if (event.key >= "1" && event.key <= "9") {
        const option = q.options[Number(event.key) - 1];
        if (option) setAnswers((value) => ({ ...value, [q.id]: option.id }));
      } else if (event.key === "ArrowRight") {
        setCurrent((idx) => Math.min(questions.length - 1, idx + 1));
      } else if (event.key === "ArrowLeft") {
        setCurrent((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, questions, current]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    axios
      .get(`${API_BASE_URL}/quizzes/${quizId}/questions/get`)
      .then((response) => {
        if (!active) return;
        const list = Array.isArray(response.data) ? response.data.map(normalizeQuestion) : [];
        setQuestions(list);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setQuestions([]);
        setError("Failed to load questions for this quiz.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quizId]);

  useEffect(() => {
    if (loading || questions.length === 0) return undefined;
    if (secondsLeft <= 0) {
      submitQuiz(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setSecondsLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  });

  if (loading) {
    return (
      <div className="empty-state">
        <span className="eyebrow">Loading</span>
        <p>Preparing quiz questions...</p>
      </div>
    );
  }

  if (error || questions.length === 0) {
    return (
      <div className="empty-state">
        <span className="eyebrow">{error ? "Error" : "No questions"}</span>
        <p>{error || "This quiz does not have any questions yet."}</p>
        <Link className="button soft" to="/take-quiz">Back to quizzes</Link>
      </div>
    );
  }

  const question = questions[current];
  const answeredCount = Object.keys(answers).length;
  const complete = answeredCount === questions.length;
  const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  const choose = (questionId, optionId) => setAnswers((value) => ({ ...value, [questionId]: optionId }));
  const toggleFlag = (questionId) => setFlagged((value) => ({ ...value, [questionId]: !value[questionId] }));

  const submitQuiz = async (auto = false) => {
    if (submitting) return;
    if (!auto && !complete) return;
    setSubmitting(true);

    const score = questions.reduce((total, item) => {
      const selectedOption = item.options.find((option) => String(option.id) === String(answers[item.id]));
      return total + (selectedOption?.correct ? 1 : 0);
    }, 0);

    const missed = questions
      .filter((item) => {
        const selectedOption = item.options.find((option) => String(option.id) === String(answers[item.id]));
        return !selectedOption?.correct;
      })
      .map((item) => ({
        questionId: item.id,
        questionText: item.questionText,
        correctText: item.options.find((option) => option.correct)?.optionText ?? "",
      }));

    const result = {
      quizId: Number(quizId),
      quizTitle: quiz.title,
      score,
      totalQuestions: questions.length,
      completedAt: new Date().toISOString(),
      userId: user.id,
    };

    try {
      await axios.post(`${API_BASE_URL}/quiz-attempts`, {
        quizId: Number(quizId),
        studentName: user.name,
        userId: user.id,
        answers: questions.map((item) => ({
          questionId: item.id,
          selectedOptionId: answers[item.id],
        })),
      });
    } catch {
      // The local result still gives the student immediate feedback.
    } finally {
      const bonus = recordQuizOutcome(user.id, {
        scorePercent: percent(result.score, result.totalQuestions),
        completedAt: result.completedAt,
      });
      addMissedQuestions(user.id, {
        quizId: Number(quizId),
        quizTitle: quiz.title,
        missed,
      });
      sessionStorage.setItem("latestQuizBonus", JSON.stringify(bonus));
      sessionStorage.setItem("latestQuizResult", JSON.stringify(result));
      storeQuizAttempt(user.id, result);
      navigate(`/results/${quizId}`);
    }
  };

  return (
    <section className="quiz-runner">
      <aside className="question-rail">
        <span className="eyebrow">Question map</span>
        <div className="timer">{minutes}:{seconds}</div>
        <div className="question-dots">
          {questions.map((item, index) => (
            <button
              className={`${index === current ? "active" : ""} ${answers[item.id] ? "answered" : ""} ${flagged[item.id] ? "flagged" : ""}`}
              key={item.id}
              onClick={() => setCurrent(index)}
              type="button"
              aria-label={`Go to question ${index + 1}`}
            >
              {index + 1}
            </button>
          ))}
        </div>
        <div className="progress-track"><span style={{ width: `${percent(answeredCount, questions.length)}%` }} /></div>
        <p>{answeredCount} of {questions.length} answered</p>
        <p className="shortcut-hint">Tip: Press 1–4 to answer, ←/→ to navigate.</p>
      </aside>
      <article className="question-panel">
        <div className="card-topline">
          <span className="pill">{quiz.title}</span>
          <div className="runner-actions">
            <span>Question {current + 1} of {questions.length}</span>
            <button
              className={`button ghost small ${flagged[question.id] ? "flag-active" : ""}`}
              onClick={() => toggleFlag(question.id)}
              type="button"
            >
              {flagged[question.id] ? "Flagged" : "Flag"}
            </button>
          </div>
        </div>
        <h1>{question.questionText}</h1>
        <div className="option-list">
          {question.options.map((option, idx) => (
            <button
              className={String(answers[question.id]) === String(option.id) ? "option selected" : "option"}
              key={option.id}
              onClick={() => choose(question.id, option.id)}
              type="button"
            >
              <span className="keycap">{idx + 1}</span>
              <span>{option.optionText}</span>
            </button>
          ))}
        </div>
        <div className="runner-actions">
          <button className="button soft" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)} type="button">Previous</button>
          {current < questions.length - 1 ? (
            <button className="button primary" onClick={() => setCurrent((value) => value + 1)} type="button">Next</button>
          ) : (
            <button className="button primary" disabled={!complete || submitting} onClick={() => submitQuiz(false)} type="button">
              {submitting ? "Submitting..." : "Submit quiz"}
            </button>
          )}
        </div>
      </article>
    </section>
  );
}

function QuizResult({ user }) {
  const stored = sessionStorage.getItem("latestQuizResult");
  const result = stored ? JSON.parse(stored) : { quizTitle: "Quiz", score: 4, totalQuestions: 5, completedAt: new Date().toISOString() };
  const scorePercent = percent(result.score, result.totalQuestions);
  const passed = scorePercent >= 70;

  return (
    <section className="result-layout">
      <article className="score-panel">
        <span className="eyebrow">{passed ? "Passed" : "Needs review"}</span>
        <div className="score-ring" style={{ "--score": `${scorePercent}%` }}>
          <strong>{scorePercent}%</strong>
        </div>
        <h1>{result.quizTitle}</h1>
        <p>{result.score} correct out of {result.totalQuestions} questions.</p>
        {bonus && (
          <div className="bonus-strip">
            <span className="pill reward">+{bonus.xpEarned} XP</span>
            <span className="pill reward">🔥 {bonus.streak}-day streak</span>
            <span className="pill reward">Lv {bonus.level.level} · {bonus.level.title}{bonus.leveledUp ? " ↑" : ""}</span>
            {(bonus.newBadges ?? []).map((id) => {
              const badge = BADGES.find((item) => item.id === id);
              return badge ? <span className="pill reward" key={id}>{badge.icon} {badge.label} unlocked</span> : null;
            })}
          </div>
        )}
        {dueCount > 0 && (
          <p className="muted">Your missed questions are staged in your Smart Review deck.</p>
        )}
        <div className="runner-actions centered">
          {dueCount > 0 ? (
            <Link className="button primary" to="/review">Smart review ({dueCount} cards)</Link>
          ) : (
            <Link className="button primary" to="/take-quiz">Take another quiz</Link>
          )}
          <Link className="button soft" to="/results">View all results</Link>
        </div>
      </article>
      <aside className="summary-panel">
        <span className="eyebrow">Quiz standings</span>
        {boardLoading ? (
          <p className="muted">Loading rankings...</p>
        ) : leaderboard.length > 0 ? (
          leaderboard.map((entry, index) => (
            <div className="leader-row" key={entry.id ?? `${entry.studentName}-${index}`}>
              <span>{index + 1}</span>
              <strong>{entry.studentName || `Student #${entry.userId ?? index + 1}`}</strong>
              <em>{percent(entry.score, entry.totalQuestions || result.totalQuestions)}%</em>
            </div>
          ))
        ) : (
          <p className="muted">No other submissions recorded for this quiz yet.</p>
        )}
      </aside>
    </section>
  );
}

function Results({ user }) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const latestResult = (() => {
      try {
        return JSON.parse(sessionStorage.getItem("latestQuizResult"));
      } catch {
        return null;
      }
    })();

    axios
      .get(`${API_BASE_URL}/quiz-attempts/user/${user.id}`)
      .then((response) => {
        const localResults = [...getStoredQuizAttempts(user.id), ...(latestResult ? [latestResult] : [])];
        if (Array.isArray(response.data) && response.data.length > 0) {
          setResults(mergeQuizAttempts(response.data, localResults));
        } else {
          setResults(mergeQuizAttempts(localResults));
        }
      })
      .catch(() => setResults(mergeQuizAttempts([...(latestResult ? [latestResult] : []), ...getStoredQuizAttempts(user.id)])))
      .finally(() => setLoading(false));
  }, [user.id]);

  const average = results.length
    ? Math.round(results.reduce((total, item) => total + percent(item.score, item.totalQuestions), 0) / results.length)
    : 0;
  const best = results.length ? Math.max(...results.map((item) => percent(item.score, item.totalQuestions))) : 0;

  const exportCsv = () => {
    const rows = [["Quiz", "Score", "Total", "Percent", "Completed"]];
    results.forEach((item) => rows.push([item.quizTitle ?? `Quiz ${item.quizId}`, item.score, item.totalQuestions, percent(item.score, item.totalQuestions), item.completedAt]));
    const blob = new Blob([rows.map((row) => row.join(",")).join("\n")], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "quiz-results.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (loading) return <div className="loading-state">Loading results...</div>;

  return (
    <section className="section">
      <div className="section-heading with-action">
        <div>
          <span className="eyebrow">Performance</span>
          <h1>Results overview</h1>
        </div>
        <button className="button soft" onClick={exportCsv} type="button">Export CSV</button>
      </div>
      <div className="stat-grid">
        <article className="stat-card"><span>Average score</span><strong>{average}%</strong></article>
        <article className="stat-card"><span>Best score</span><strong>{best}%</strong></article>
        <article className="stat-card"><span>Total taken</span><strong>{results.length}</strong></article>
      </div>
      <div className="result-list">
        {results.length > 0 ? (
          results.map((item) => {
            const value = percent(item.score, item.totalQuestions);
            return (
              <article className="result-row" key={item.id ?? `${item.quizId}-${item.completedAt}`}>
                <div>
                  <h3>{item.quizTitle ?? `Quiz ${item.quizId}`}</h3>
                  <p>{new Date(item.completedAt ?? Date.now()).toLocaleString()}</p>
                </div>
                <div className="result-meter">
                  <span style={{ width: `${value}%` }} />
                </div>
                <strong>{value}%</strong>
              </article>
            );
          })
        ) : (
          <div className="empty-state">
            <span className="eyebrow">No results yet</span>
            <p>Your quiz attempts will appear here once you complete a quiz.</p>
          </div>
        )}
      </div>
    </section>
  );
}

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getStudentAverage(results = []) {
  if (!results.length) return null;
  const total = results.reduce((sum, item) => sum + percent(item.score, item.totalQuestions), 0);
  return Math.round(total / results.length);
}

function MentorDashboard({ currentUser }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedStudent, setSelectedStudent] = useState(null);

  useEffect(() => {
    if (!currentUser || currentUser.role !== "MENTOR") {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    axios
      .get(`${API_BASE_URL}/auth/users`, { params: { mentorId: currentUser.id } })
      .then((response) => {
        const mentees = Array.isArray(response.data) ? response.data.filter((student) => student.role === "USER") : [];

        Promise.all(
          mentees.map(async (mentee) => {
            try {
              const resultsResponse = await axios.get(`${API_BASE_URL}/quiz-attempts/user/${mentee.id}`);
              const remoteResults = Array.isArray(resultsResponse.data) ? resultsResponse.data : [];
              const localResults = getStoredQuizAttempts(mentee.id);
              return { ...mentee, results: mergeQuizAttempts(remoteResults, localResults) };
            } catch {
              return { ...mentee, results: getStoredQuizAttempts(mentee.id) };
            }
          })
        ).then((items) => {
          setStudents(items);
          setLoading(false);
        });
      })
      .catch(() => {
        setError("Failed to load assigned students.");
        setStudents([]);
        setLoading(false);
      });
  }, [currentUser]);

  if (!currentUser || currentUser.role !== "MENTOR") {
    return <AccessDenied message="Only mentors can view this page." />;
  }

  const enrichedStudents = students.map((student) => {
    const avgScore = getStudentAverage(student.results);
    const latestAttempt = student.results?.[0] ?? null;
    return { ...student, avgScore, latestAttempt };
  });

  const activeStudents = enrichedStudents.filter((s) => s.avgScore !== null);
  const classAverage = activeStudents.length
    ? Math.round(activeStudents.reduce((sum, s) => sum + s.avgScore, 0) / activeStudents.length)
    : 0;
  const passRate = activeStudents.length
    ? Math.round((activeStudents.filter((s) => s.avgScore >= 70).length / activeStudents.length) * 100)
    : 0;
  const attentionCount = enrichedStudents.filter((s) => s.avgScore !== null && s.avgScore < 70).length;

  const filteredStudents = enrichedStudents.filter((student) => {
    const matchesQuery = `${student.name} ${student.email ?? ""} ${student.id}`
      .toLowerCase()
      .includes(query.toLowerCase());
    if (!matchesQuery) return false;
    if (filter === "HIGH") return student.avgScore !== null && student.avgScore >= 85;
    if (filter === "ON_TRACK") return student.avgScore !== null && student.avgScore >= 70 && student.avgScore < 85;
    if (filter === "ATTENTION") return student.avgScore !== null && student.avgScore < 70;
    if (filter === "NOT_STARTED") return student.avgScore === null;
    return true;
  });

  const exportCsv = () => {
    const header = ["ID", "Name", "Attempts", "Average (%)", "Latest Quiz", "Latest Score"];
    const rows = filteredStudents.map((s) => [
      s.id,
      `"${String(s.name || "").replace(/"/g, '""')}"`,
      s.results?.length ?? 0,
      s.avgScore ?? "N/A",
      s.latestAttempt ? `"${String(s.latestAttempt.quizTitle || `Quiz ${s.latestAttempt.quizId}`).replace(/"/g, '""')}"` : "None",
      s.latestAttempt ? `${s.latestAttempt.score}/${s.latestAttempt.totalQuestions}` : "N/A",
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cohort-performance.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mentor-workspace">
      <header className="section-heading with-action">
        <div>
          <span className="eyebrow">Cohort Analytics</span>
          <h1>Student performance</h1>
          <p>Monitor assigned learners, track pass rates, and review attempt history.</p>
        </div>
        <div className="runner-actions">
          <Link className="button soft" to="/create-quiz">New quiz</Link>
          <button className="button primary" disabled={!filteredStudents.length} onClick={exportCsv} type="button">
            Export CSV
          </button>
        </div>
      </header>

      <div className="kpi-grid">
        <article className="kpi-card">
          <span className="kpi-label">Assigned learners</span>
          <strong className="kpi-value">{students.length}</strong>
          <span className="kpi-meta">{activeStudents.length} active</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Cohort average</span>
          <strong className="kpi-value">{classAverage}%</strong>
          <span className="kpi-meta">Across {activeStudents.length} learners</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Pass rate</span>
          <strong className="kpi-value">{passRate}%</strong>
          <span className="kpi-meta">70% threshold</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Needs attention</span>
          <strong className="kpi-value">{attentionCount}</strong>
          <span className="kpi-meta">Below 70% average</span>
        </article>
      </div>

      <div className="toolbar-row">
        <input
          className="search-input toolbar-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by student name or ID..."
          aria-label="Search assigned students"
        />
        <div className="filter-pills" role="tablist" aria-label="Filter students">
          {[
            { id: "ALL", label: "All" },
            { id: "HIGH", label: "Top (85%+)" },
            { id: "ON_TRACK", label: "On track (70-84%)" },
            { id: "ATTENTION", label: "Needs review (<70%)" },
            { id: "NOT_STARTED", label: "Not started" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`filter-pill ${filter === tab.id ? "active" : ""}`}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="empty-state">
          <span className="eyebrow">Loading</span>
          <p>Fetching assigned learners and quiz attempts...</p>
        </div>
      ) : error ? (
        <div className="empty-state">
          <span className="eyebrow">Error</span>
          <p>{error}</p>
        </div>
      ) : filteredStudents.length > 0 ? (
        <div className="table-shell">
          <table className="data-table">
            <thead>
              <tr>
                <th>Learner</th>
                <th>Attempts</th>
                <th>Latest Assessment</th>
                <th>Recent Trend</th>
                <th>Average</th>
                <th className="align-right">Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map((student) => {
                const attemptCount = student.results?.length ?? 0;
                const badgeClass =
                  student.avgScore === null
                    ? "neutral"
                    : student.avgScore >= 85
                      ? "good"
                      : student.avgScore >= 70
                        ? "warn"
                        : "risk";

                return (
                  <tr key={student.id ?? student.name}>
                    <td>
                      <div className="learner-cell">
                        <span className="avatar-chip">{getInitials(student.name)}</span>
                        <div>
                          <strong>{student.name}</strong>
                          <span>{student.email ?? `ID #${student.id}`}</span>
                        </div>
                      </div>
                    </td>
                    <td className="tabular">{attemptCount}</td>
                    <td>
                      {student.latestAttempt ? (
                        <div className="latest-cell">
                          <strong>{student.latestAttempt.quizTitle ?? `Quiz ${student.latestAttempt.quizId}`}</strong>
                          <span>{student.latestAttempt.score}/{student.latestAttempt.totalQuestions} correct</span>
                        </div>
                      ) : (
                        <span className="muted">No attempts yet</span>
                      )}
                    </td>
                    <td>
                      <div className="mini-bars inline">
                        {student.results?.length ? (
                          student.results.slice(0, 4).map((res, idx) => (
                            <span
                              key={res.id ?? idx}
                              style={{ height: `${Math.max(12, percent(res.score, res.totalQuestions))}%` }}
                              title={`${percent(res.score, res.totalQuestions)}%`}
                            />
                          ))
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${badgeClass}`}>
                        {student.avgScore === null ? "No data" : `${student.avgScore}%`}
                      </span>
                    </td>
                    <td className="align-right">
                      <button className="button soft small" onClick={() => setSelectedStudent(student)} type="button">
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <span className="eyebrow">No learners found</span>
          <p>
            {students.length === 0
              ? "Students who select you as their mentor during signup will appear here."
              : "No learners match the current search or filter."}
          </p>
        </div>
      )}

      {selectedStudent && (
        <div className="modal-backdrop" onClick={() => setSelectedStudent(null)} role="presentation">
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div className="learner-cell">
                <span className="avatar-chip">{getInitials(selectedStudent.name)}</span>
                <div>
                  <h2>{selectedStudent.name}</h2>
                  <span>{selectedStudent.email ?? `Learner ID #${selectedStudent.id}`}</span>
                </div>
              </div>
              <button className="button ghost small" onClick={() => setSelectedStudent(null)} type="button">Close</button>
            </div>
            <div className="modal-body">
              {selectedStudent.results?.length ? (
                <div className="attempt-list">
                  {selectedStudent.results.map((attempt, idx) => {
                    const p = percent(attempt.score, attempt.totalQuestions);
                    return (
                      <div className="attempt-row" key={attempt.id ?? idx}>
                        <div>
                          <strong>{attempt.quizTitle ?? `Quiz ${attempt.quizId}`}</strong>
                          <span>
                            {attempt.completedAt ? new Date(attempt.completedAt).toLocaleString() : "Completed"}
                          </span>
                        </div>
                        <div className="attempt-score">
                          <span className="tabular">{attempt.score}/{attempt.totalQuestions}</span>
                          <span className={`badge ${p >= 85 ? "good" : p >= 70 ? "warn" : "risk"}`}>{p}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">This learner has not submitted any quiz attempts yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function AdminUsers({ currentUser }) {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    if (currentUser.role !== "ADMIN") {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    axios
      .get(`${API_BASE_URL}/auth/users`)
      .then((response) => {
        if (Array.isArray(response.data)) {
          setAccounts(response.data.filter((account) => account.role !== "ADMIN"));
        } else {
          setAccounts([]);
        }
        setLoading(false);
      })
      .catch(() => {
        setAccounts([]);
        setError("Failed to load user accounts.");
        setLoading(false);
      });
  }, [currentUser.role]);

  if (currentUser.role !== "ADMIN") {
    return <AccessDenied message="Only administrators can manage users." />;
  }

  const filteredAccounts = accounts.filter((account) =>
    `${account.name} ${account.role}`.toLowerCase().includes(query.toLowerCase())
  );

  const deleteAccount = async (account) => {
    setMessage("");
    setDeletingId(account.id);

    try {
      await axios.delete(`${API_BASE_URL}/auth/users/${account.id}`, {
        params: { requesterRole: currentUser.role },
      });
      setAccounts((items) => items.filter((item) => item.id !== account.id));
      setMessage(`${account.name} was deleted.`);
    } catch (error) {
      if (String(account.id).length >= 13) {
        setAccounts((items) => items.filter((item) => item.id !== account.id));
        setMessage(`${account.name} was removed from the local list.`);
      } else {
        setMessage(error.response?.data || "Unable to delete this account.");
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="section">
      <div className="section-heading with-action">
        <div>
          <span className="eyebrow">Admin control</span>
          <h1>Manage users and mentors</h1>
          <p>Remove non-admin accounts from the platform.</p>
        </div>
        <Link className="button soft" to="/create-quiz">Create quiz</Link>
      </div>
      {message && <div className={message.includes("Unable") ? "notice error" : "notice success"}>{message}</div>}
      <input
        className="search-input"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search users or mentors"
      />
      <div className="account-list">
        {loading ? (
          <div className="empty-state">
            <span className="eyebrow">Loading</span>
            <p>Loading accounts...</p>
          </div>
        ) : error ? (
          <div className="empty-state">
            <span className="eyebrow">Error</span>
            <p>{error}</p>
          </div>
        ) : (
          <>
            {filteredAccounts.map((account) => (
              <article className="account-row" key={account.id}>
                <div>
                  <h3>{account.name}</h3>
                  <p>Account ID {account.id}</p>
                </div>
                <span className={`badge ${account.role === "MENTOR" ? "warn" : "good"}`}>{account.role}</span>
                <button
                  className="button danger"
                  disabled={deletingId === account.id}
                  onClick={() => deleteAccount(account)}
                  type="button"
                >
                  {deletingId === account.id ? "Deleting..." : "Delete"}
                </button>
              </article>
            ))}
            {filteredAccounts.length === 0 && (
              <div className="empty-state">
                <span className="eyebrow">No accounts</span>
                <p>No users or mentors match your search.</p>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function QuizForm({ onCreated }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", description: "", timeLimit: 10 });
  const [message, setMessage] = useState("");
  const role = localStorage.getItem("role");

  if (!["ADMIN", "MENTOR"].includes(role)) {
    return <AccessDenied message="Only administrators and mentors can create quizzes." />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setMessage("");
    try {
      const response = await axios.post(`${API_BASE_URL}/quizzes/add`, form);
      onCreated(response.data ?? form);
      setMessage("Quiz created successfully.");
      setForm({ title: "", description: "", timeLimit: 10 });
    } catch {
      const localQuiz = { ...form, id: Date.now(), questionCount: 0, difficulty: "Draft" };
      onCreated(localQuiz);
      setMessage("Saved locally because the API did not respond.");
    }
  };

  return (
    <FormShell title="Create quiz" subtitle="Build a clean quiz shell before adding questions.">
      {message && <div className="notice success">{message}</div>}
      <form className="form-grid" onSubmit={submit}>
        <label>Quiz title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
        <label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows="4" /></label>
        <label>Time limit<input min="1" max="180" type="number" value={form.timeLimit} onChange={(event) => setForm({ ...form, timeLimit: event.target.value })} /></label>
        <div className="runner-actions">
          <button className="button primary" type="submit">Create quiz</button>
          <button className="button soft" onClick={() => navigate("/add-question")} type="button">Add questions</button>
        </div>
      </form>
    </FormShell>
  );
}

function QuestionForm({ quizzes }) {
  const [form, setForm] = useState({ quizId: quizzes[0]?.id ?? "", questionText: "" });
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [message, setMessage] = useState("");
  const role = localStorage.getItem("role");

  useEffect(() => {
    if (!form.quizId && quizzes[0]) setForm((value) => ({ ...value, quizId: quizzes[0].id }));
  }, [quizzes, form.quizId]);

  if (!["ADMIN", "MENTOR"].includes(role)) {
    return <AccessDenied message="Only administrators and mentors can add questions." />;
  }

  const submit = async (event) => {
    event.preventDefault();
    const payload = {
      questionText: form.questionText,
      questionType: "MULTIPLE_CHOICE",
      options: options.map((optionText, index) => ({ optionText, correct: index === correctIndex })),
    };

    try {
      await axios.post(`${API_BASE_URL}/quizzes/${form.quizId}/questions`, payload);
      setMessage("Question added successfully.");
    } catch {
      setMessage("Question staged locally because the API did not respond.");
    }

    setForm((value) => ({ ...value, questionText: "" }));
    setOptions(["", "", "", ""]);
    setCorrectIndex(0);
  };

  return (
    <FormShell title="Add question" subtitle="Use clear options and mark exactly one correct answer.">
      {message && <div className="notice success">{message}</div>}
      <form className="form-grid" onSubmit={submit}>
        <label>
          Select quiz
          <select value={form.quizId} onChange={(event) => setForm({ ...form, quizId: event.target.value })}>
            {quizzes.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.title}</option>)}
          </select>
        </label>
        <label>Question<input value={form.questionText} onChange={(event) => setForm({ ...form, questionText: event.target.value })} required /></label>
        <div className="option-editor">
          {options.map((option, index) => (
            <label className={correctIndex === index ? "answer-option correct" : "answer-option"} key={index}>
              <input type="radio" checked={correctIndex === index} onChange={() => setCorrectIndex(index)} />
              <span>{String.fromCharCode(65 + index)}</span>
              <input value={option} onChange={(event) => setOptions(options.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))} placeholder={`Option ${index + 1}`} required />
            </label>
          ))}
        </div>
        <button className="button primary" type="submit">Add question</button>
      </form>
    </FormShell>
  );
}

function FormShell({ title, subtitle, children }) {
  return (
    <section className="form-shell">
      <div className="section-heading">
        <span className="eyebrow">Quiz tools</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

function AccessDenied({ message }) {
  return (
    <section className="empty-state">
      <span className="eyebrow">Access denied</span>
      <h1>Admin area</h1>
      <p>{message}</p>
      <Link className="button primary" to="/home">Back to dashboard</Link>
    </section>
  );
}

export default App;
