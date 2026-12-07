import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStudentGuard } from '../utils/hooks/useAuthGuard';
import { useAuth } from '../components/contexts/AuthContext';
import { fetchStudentCourses, fetchStudentLessons } from '../utils/studentApi';
import { API_BASE_URL } from '../config/apiConfig';
import { clearLessonTestSession } from '../utils/lessonTestJob';
import LessonVideoPlayer from '../components/LessonVideoPlayer';
import MarkdownRenderer from '../components/learning/MarkdownRenderer';
import UploadModal from '../components/learning/UploadModal';
import aiAssistant from '../components/learning/AIAssistantService';
const VIEW_OPTIONS = [
  { id: 'split', label: '動画・教科書並べて表示' },
  { id: 'video', label: '動画のみ' },
  { id: 'text', label: '教科書のみ' },
];

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
  'Content-Type': 'application/json',
});

const fileNameOf = (key) => {
  if (!key) return '';
  const parts = String(key).split('/');
  return parts[parts.length - 1].trim().toLowerCase();
};

const sectionLabel = (section) => {
  const title = String(section.section_title || section.video_title || '').trim();
  if (title) return title;
  const file = String(section.text_file_key || '').split('/').pop() || '';
  return file.replace(/\.md$/i, '').trim();
};

const StudentLearningPage = ({ preview = false }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentUser } = useStudentGuard({ allowPreview: preview });
  const courseId = searchParams.get('course');
  const lessonId = searchParams.get('lesson');
  const homePath = preview
    ? (courseId ? `/instructor/course-preview?course=${encodeURIComponent(courseId)}` : '/instructor/courses')
    : '/student/dashboard';
  const learningPath = preview ? '/instructor/course-preview' : '/student/enhanced-learning';
  const { logout } = useAuth();
  const [course, setCourse] = useState(null);
  const [lesson, setLesson] = useState(null);
  const [sections, setSections] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [sectionsOpen, setSectionsOpen] = useState(true);
  const [aiOpen, setAiOpen] = useState(false);
  const [viewMode, setViewMode] = useState('split');
  const [textContent, setTextContent] = useState('');
  const [textLoading, setTextLoading] = useState(false);
  const [aiInput, setAiInput] = useState('');
  const [aiMessages, setAiMessages] = useState([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const textScrollRef = useRef(null);
  const selectedSectionRef = useRef(null);
  const videoAreaRef = useRef(null);
  const splitPaneRef = useRef(null);
  const splitDraggingRef = useRef(false);
  const learningRowRef = useRef(null);
  const aiAsideRef = useRef(null);
  const aiDraggingRef = useRef(false);
  const aiDragOffsetRef = useRef(0);
  const [videoShare, setVideoShare] = useState(50);
  const [splitDragging, setSplitDragging] = useState(false);
  const [aiPanelWidth, setAiPanelWidth] = useState(320);
  const [aiDragging, setAiDragging] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!currentUser?.id) return;
      if (!courseId || !lessonId) {
        setLoading(false);
        setError('開くレッスンが指定されていません。');
        return;
      }
      try {
        setLoading(true);
        setError(null);
        const courseRequest = preview
          ? fetch(`${API_BASE_URL}/api/courses/${courseId}`, { headers: authHeaders() })
          : fetchStudentCourses();
        const lessonRequest = preview
          ? Promise.resolve(null)
          : fetchStudentLessons(courseId);
        const [coursesResponse, lessonsResponse, sectionsResponse, currentResponse] = await Promise.all([
          courseRequest,
          lessonRequest,
          fetch(`${API_BASE_URL}/api/lesson-text-video-links/lesson/${lessonId}`, { headers: authHeaders() }),
          preview
            ? Promise.resolve(null)
            : fetch(`${API_BASE_URL}/api/learning/current-lesson?courseId=${courseId}`, { headers: authHeaders() }),
        ]);
        let foundCourse = null;
        let foundLesson = null;
        if (preview) {
          const courseJson = coursesResponse.ok ? await coursesResponse.json() : {};
          const courseData = courseJson.data || {};
          foundCourse = courseData.id ? { id: courseData.id, title: courseData.title } : null;
          const lessonList = Array.isArray(courseData.lessons) ? courseData.lessons : [];
          foundLesson = lessonList.find((item) => Number(item.id) === Number(lessonId)) || null;
        } else {
          const enrolled = coursesResponse?.success ? (coursesResponse.data || []) : [];
          foundCourse = enrolled.find((item) => Number(item.id) === Number(courseId)) || null;
          const lessonList = lessonsResponse?.success ? (lessonsResponse.data || []) : [];
          foundLesson = lessonList.find((item) => Number(item.id) === Number(lessonId)) || null;
        }
        const sectionData = sectionsResponse.ok ? await sectionsResponse.json() : { data: [] };
        let resumeFile = '';
        if (!preview && currentResponse?.ok) {
          const currentData = await currentResponse.json();
          const rows = Array.isArray(currentData.data) ? currentData.data : [];
          const resume = rows.find((item) => Number(item.lesson_id) === Number(lessonId));
          resumeFile = fileNameOf(resume?.last_viewed_section_text_key);
        }
        const nextSections = [...(sectionData.data || [])]
          .sort((left, right) => Number(left.link_order || 0) - Number(right.link_order || 0))
          .map((section, index) => ({
            id: section.id ?? `${lessonId}-${index}`,
            label: sectionLabel(section),
            youtubeUrl: section.youtube_url || '',
            textFileKey: section.text_file_key || '',
            isResume: Boolean(resumeFile && fileNameOf(section.text_file_key) === resumeFile),
          }))
          .filter((section) => section.label);
        const requested = Number(new URLSearchParams(window.location.search).get('section'));
        const resumeIndex = nextSections.findIndex((section) => section.isResume);
        const initialIndex = Number.isInteger(requested) && requested >= 0 && requested < nextSections.length
          ? requested
          : (resumeIndex >= 0 ? resumeIndex : 0);
        if (cancelled) return;
        setCourse(foundCourse);
        setLesson(foundLesson);
        setSections(nextSections);
        setSelectedIndex(initialIndex);
        if (!foundCourse || !foundLesson) setError('このレッスンは見られません。');
      } catch (loadError) {
        console.error('学習画面の取得に失敗しました:', loadError);
        if (!cancelled) setError('学習画面を読み込めませんでした。');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, courseId, lessonId, preview]);

  useEffect(() => {
    selectedSectionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, sections.length]);

  const selectSection = (index) => {
    setSelectedIndex(index);
    const params = new URLSearchParams(searchParams);
    params.set('section', String(index));
    navigate(`${learningPath}?${params.toString()}`, { replace: true });
  };

  const startLearning = (mode) => {
    setViewMode(mode);
    setSectionsOpen(false);
  };

  const toggleAiPanel = () => {
    if (!aiOpen) setSectionsOpen(false);
    setAiOpen((open) => !open);
  };

  const openSectionTest = (index) => {
    if (preview) {
      window.alert('プレビューではテストの実施はできません。');
      return;
    }
    sessionStorage.removeItem(`test_data_${lessonId}_${index}`);
    const params = new URLSearchParams({
      lesson: String(lessonId),
      section: String(index),
    });
    if (courseId) params.set('course', String(courseId));
    navigate(`/student/section-test?${params.toString()}`);
  };

  const openLessonTest = () => {
    if (preview) {
      window.alert('プレビューではテストの実施はできません。');
      return;
    }
    clearLessonTestSession(lessonId);
    const params = new URLSearchParams({ lesson: String(lessonId) });
    if (courseId) params.set('course', String(courseId));
    navigate(`/student/lesson-test?${params.toString()}`);
  };

  const selectedSection = sections[selectedIndex] || null;

  const showText = viewMode === 'text' || viewMode === 'split';
  const needsLessonText = showText || aiOpen;

  useEffect(() => {
    if (!needsLessonText || !selectedSection?.textFileKey) {
      if (needsLessonText && selectedSection && !selectedSection.textFileKey) setTextContent('');
      return undefined;
    }
    let cancelled = false;
    const loadText = async () => {
      setTextLoading(true);
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/test/learning/extract-text?s3Key=${encodeURIComponent(selectedSection.textFileKey)}`,
          { headers: authHeaders() }
        );
        const raw = response.ok ? await response.text() : '';
        let content = '';
        const trimmed = raw.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          const data = JSON.parse(trimmed);
          const payload = data?.data;
          content = (typeof payload === 'string' ? payload : '')
            || payload?.text
            || payload?.textContent
            || data?.text
            || '';
        } else {
          content = raw;
        }
        if (!cancelled) setTextContent(content);
      } catch (textError) {
        console.error('教科書の取得に失敗しました:', textError);
        if (!cancelled) setTextContent('');
      } finally {
        if (!cancelled) setTextLoading(false);
      }
    };
    loadText();
    return () => {
      cancelled = true;
    };
  }, [needsLessonText, selectedSection]);

  const askAi = async () => {
    if (preview) {
      window.alert('プレビューではAIへの質問はできません。');
      return;
    }
    const question = aiInput.trim();
    if (!question || aiLoading) return;
    setAiInput('');
    setAiMessages((current) => [...current, { role: 'user', text: question }]);
    setAiLoading(true);
    const result = await aiAssistant.askQuestion(
      question,
      textContent || selectedSection?.label || '',
      lesson?.title || '',
      [],
      {
        lessonId: lesson?.id || lessonId,
        source: 'lesson_assist',
      }
    );
    const answer = result.success ? result.answer : (result.fallbackAnswer || '回答を取得できませんでした。');
    setAiMessages((current) => [...current, { role: 'ai', text: answer }]);
    setAiLoading(false);
  };

  const openAssignment = () => {
    if (preview) {
      window.alert('プレビューでは課題の提出はできません。');
      return;
    }
    if (!lesson?.has_assignment) {
      window.alert('このレッスンに課題はありません。');
      return;
    }
    setShowUpload(true);
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!(file.type.includes('zip') || file.name.toLowerCase().endsWith('.zip'))) {
      window.alert('ZIPファイルのみアップロード可能です');
      return;
    }
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('lessonId', lessonId);
      const response = await fetch(`${API_BASE_URL}/api/learning/upload-assignment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
        body: formData,
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success) {
        setShowUpload(false);
        window.alert('成果物のアップロードが完了しました。');
      } else {
        window.alert(data.message ? `アップロードに失敗しました: ${data.message}` : 'アップロードに失敗しました。');
      }
    } catch (uploadError) {
      console.error('課題のアップロードに失敗しました:', uploadError);
      window.alert('アップロード中にエラーが発生しました。');
    }
  };

  const handleLogout = () => {
    if (window.confirm('ログアウトしますか？')) {
      localStorage.removeItem('autoLoginCode');
      localStorage.removeItem('tempPassword');
      localStorage.removeItem('loginCode');
      localStorage.removeItem('temp_password');
      localStorage.removeItem('autoLoginUser');
      localStorage.removeItem('autoLoginTarget');
      logout();
    }
  };

  const updateVideoShare = (clientX) => {
    const pane = splitPaneRef.current;
    if (!pane) return;
    const bounds = pane.getBoundingClientRect();
    const usable = bounds.width - 16;
    if (usable <= 0) return;
    const min = Math.min(160, usable / 2);
    const next = Math.min(Math.max(clientX - bounds.left, min), usable - min);
    setVideoShare((next / usable) * 100);
  };

  const startSplitDrag = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      // ポインタを取れない場合も、バー上の移動で幅は更新する
    }
    splitDraggingRef.current = true;
    setSplitDragging(true);
    event.currentTarget.focus();
    updateVideoShare(event.clientX);
  };

  const moveSplitDrag = (event) => {
    if (!splitDraggingRef.current) return;
    updateVideoShare(event.clientX);
  };

  const endSplitDrag = (event) => {
    if (!splitDraggingRef.current) return;
    splitDraggingRef.current = false;
    setSplitDragging(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const closeSections = () => {
    setSectionsOpen((open) => (open ? false : open));
  };

  useEffect(() => {
    const onWindowBlur = () => {
      window.setTimeout(() => {
        const active = document.activeElement;
        if (active?.tagName === 'IFRAME' && videoAreaRef.current?.contains(active)) {
          setSectionsOpen((open) => (open ? false : open));
        }
      }, 0);
    };
    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, []);

  const nudgeSplit = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? -4 : 4;
    setVideoShare((current) => Math.min(80, Math.max(20, current + delta)));
  };

  const clampAiWidth = (width) => {
    const bounds = learningRowRef.current?.getBoundingClientRect();
    const min = 260;
    const max = bounds ? Math.max(min, Math.min(bounds.width - 200, bounds.width * 0.7)) : 640;
    return Math.min(Math.max(width, min), max);
  };

  const updateAiWidth = (clientX) => {
    const bounds = learningRowRef.current?.getBoundingClientRect();
    if (!bounds) return;
    setAiPanelWidth(clampAiWidth(bounds.right - (clientX + aiDragOffsetRef.current)));
  };

  const startAiDrag = (event) => {
    if (event.button !== 0) return;
    const bounds = learningRowRef.current?.getBoundingClientRect();
    if (!bounds) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      // ポインタを取れない場合も、バー上の移動で幅は更新する
    }
    if (aiAsideRef.current) aiAsideRef.current.style.transition = 'none';
    aiDragOffsetRef.current = bounds.right - aiPanelWidth - event.clientX;
    aiDraggingRef.current = true;
    setAiDragging(true);
    event.currentTarget.focus();
  };

  const moveAiDrag = (event) => {
    if (!aiDraggingRef.current) return;
    updateAiWidth(event.clientX);
  };

  const endAiDrag = (event) => {
    if (!aiDraggingRef.current) return;
    aiDraggingRef.current = false;
    setAiDragging(false);
    if (aiAsideRef.current) aiAsideRef.current.style.transition = '';
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const nudgeAiWidth = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? 24 : -24;
    setAiPanelWidth((current) => clampAiWidth(current + delta));
  };

  useEffect(() => {
    if (!splitDragging && !aiDragging) return undefined;
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
    };
  }, [splitDragging, aiDragging]);

  const lessonNeedsAssignment = lesson?.has_assignment === 1 || lesson?.has_assignment === true;
  const assignmentRequired = lessonNeedsAssignment && !preview;
  const assignmentTitle = preview
    ? 'プレビューでは課題の提出はできません'
    : (lessonNeedsAssignment ? '課題を提出する' : 'このレッスンに課題はありません');

  if (!currentUser) {
    return (
      <div className="student-shell min-h-screen bg-gradient-to-br from-blue-50 to-cyan-50 flex items-center justify-center">
        <div className="text-blue-600 text-xl font-semibold">認証中...</div>
      </div>
    );
  }

  return (
    <div className="student-shell flex h-screen flex-col overflow-hidden bg-gradient-to-br from-blue-50 to-cyan-50">
      <div className="student-chrome bg-gradient-to-r from-blue-500 to-cyan-600 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white">
                <Link to={homePath} className="hover:underline" title="ダッシュボードへ戻る">
                  Study Sphere
                </Link>
              </h1>
              <span className="px-3 py-1 bg-white bg-opacity-20 rounded-full text-sm font-semibold">利用者</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg font-medium text-white bg-white/15 hover:bg-white/25 transition-colors"
                onClick={() => {
                  if (!preview) navigate('/student/account');
                }}
                title={preview ? '閲覧用ユーザー' : 'アカウント情報'}
              >
                {preview ? '閲覧用ユーザー' : currentUser.name}さん
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg font-medium text-white bg-white/15 hover:bg-white/25 transition-colors"
                onClick={preview
                  ? () => navigate(courseId ? `/instructor/courses/${courseId}` : '/instructor/courses')
                  : handleLogout}
                title={preview ? 'スタッフ画面へ戻る' : 'ログアウト'}
              >
                {preview ? 'スタッフ画面へ戻る' : 'ログアウト'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="student-nav bg-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          {course?.title && (
            <p className="text-sm text-gray-500">{course.title}</p>
          )}
          <div className="flex items-center gap-3">
            {lesson?.title && (
              <h2 className="min-w-0 flex-1 text-xl font-bold text-gray-800">
                <button
                  type="button"
                  className="text-left hover:underline"
                  onClick={() => setSectionsOpen(true)}
                  aria-expanded={sectionsOpen}
                  title="セクションメニューを開く"
                >
                  {lesson.title}
                </button>
              </h2>
            )}
            <button
              type="button"
              className="ml-auto inline-flex shrink-0 items-center gap-2 rounded-lg bg-blue-500 px-3 py-1.5 text-sm font-medium text-white"
              onClick={toggleAiPanel}
              aria-pressed={aiOpen}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2.4 13.6 7.4 18.6 9 13.6 10.6 12 15.6 10.4 10.6 5.4 9 10.4 7.4 12 2.4Z" />
                <path d="M18.2 13.2 19.1 15.7 21.6 16.6 19.1 17.5 18.2 20 17.3 17.5 14.8 16.6 17.3 15.7 18.2 13.2Z" />
              </svg>
              AI質問
            </button>
          </div>
        </div>
      </div>

      <div ref={learningRowRef} className="relative flex min-h-0 flex-1">
        <aside className={`h-full shrink-0 overflow-hidden bg-white transition-[width] duration-300 ease-out ${
          sectionsOpen ? 'w-80 border-r border-gray-200' : 'w-0'
        }`}>
          <div className="flex h-full w-80 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {loading && <p className="text-sm text-gray-500">読み込み中...</p>}
              {!loading && error && <p className="text-sm text-red-600">{error}</p>}
              {!loading && !error && (
                <ol className="space-y-3">
                  {sections.map((section, index) => {
                    const selected = index === selectedIndex;
                    return (
                      <li
                        key={section.id}
                        ref={selected ? selectedSectionRef : null}
                        className={`rounded-xl border p-2 ${
                          selected ? 'border-blue-600 bg-gray-100' : 'border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          className={`flex w-full flex-col items-start gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                            selected
                              ? 'bg-blue-500 text-white shadow-sm'
                              : 'border border-gray-200 bg-gray-100 text-gray-800 hover:bg-gray-200'
                          }`}
                          onClick={() => selectSection(index)}
                          aria-current={selected ? 'true' : undefined}
                        >
                          <span className="w-full">{section.label}</span>
                          {(selected || section.isResume) && (
                            <span className="flex flex-wrap gap-2">
                              {selected && (
                                <span className="rounded-full border border-current px-2 py-0.5 text-xs font-semibold">
                                  学習中
                                </span>
                              )}
                              {section.isResume && (
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  selected ? 'border border-current' : 'bg-white text-gray-800'
                                }`}>
                                  前回の位置
                                </span>
                              )}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          className={`ml-4 mt-2 inline-flex rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-800 ${
                            selected ? 'bg-white hover:bg-gray-50' : 'bg-gray-100 hover:bg-gray-200'
                          }`}
                          onClick={() => openSectionTest(index)}
                        >
                          テスト
                        </button>
                      </li>
                    );
                  })}
                  {sections.length === 0 && (
                    <li className="text-sm text-gray-500">セクションはありません。</li>
                  )}
                  <li className="border-t border-gray-200 pt-3">
                    <button
                      type="button"
                      className="w-full rounded-lg border border-gray-200 bg-gray-100 px-3 py-2.5 text-left text-sm font-semibold text-gray-800 hover:bg-gray-200"
                      onClick={openLessonTest}
                    >
                      レッスンテスト実施
                    </button>
                  </li>
                </ol>
              )}
            </div>
          </div>
        </aside>
        <section className={`flex min-h-0 min-w-0 flex-1 flex-col ${aiDragging ? 'pointer-events-none' : ''}`}>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-3">
            {VIEW_OPTIONS.map((option) => {
              const active = viewMode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`rounded-lg px-4 py-2 text-sm font-medium ${
                    active
                      ? 'bg-blue-500 text-white'
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-800'
                  }`}
                  onClick={() => startLearning(option.id)}
                  aria-pressed={active}
                >
                  {option.label}
                </button>
              );
            })}
            <button
              type="button"
              className={`rounded-lg border px-4 py-2 text-sm font-medium ${
                assignmentRequired
                  ? 'border-gray-200 bg-white text-gray-800 hover:bg-gray-100'
                  : 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400'
              }`}
              onClick={openAssignment}
              disabled={!assignmentRequired}
              title={assignmentTitle}
            >
              課題の提出
            </button>
            <button
              type="button"
              className={`rounded-lg px-4 py-2 text-sm font-medium ${
                sectionsOpen
                  ? 'bg-blue-500 text-white'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-800'
              }`}
              onClick={() => setSectionsOpen((open) => !open)}
              aria-expanded={sectionsOpen}
              aria-pressed={sectionsOpen}
              title={sectionsOpen ? 'セクションメニューを閉じる' : 'セクションメニューを開く'}
            >
              メニュー
            </button>
          </div>
          <div className="min-h-0 flex-1 p-4">
            {(viewMode === 'video' || viewMode === 'split') && (
              <div
                ref={viewMode === 'split' ? splitPaneRef : null}
                className={viewMode === 'split' ? 'flex h-full min-h-0' : 'h-full'}
              >
                <div
                  ref={videoAreaRef}
                  className={`${viewMode === 'split' ? 'min-h-0 min-w-0' : 'h-full'} ${splitDragging ? 'pointer-events-none' : ''}`}
                  style={viewMode === 'split' ? { flex: `${videoShare} 1 0` } : undefined}
                  onClickCapture={closeSections}
                >
                  {loading ? (
                    <p className="text-sm text-gray-500">読み込み中...</p>
                  ) : selectedSection?.youtubeUrl ? (
                    <LessonVideoPlayer
                      videoUrl={selectedSection.youtubeUrl}
                      title={selectedSection.label}
                      containerClassName="h-full w-full overflow-hidden bg-black"
                    />
                  ) : (
                    <p className="text-sm text-gray-500">このセクションに動画はありません。</p>
                  )}
                </div>
                {viewMode === 'split' && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="動画と教科書の幅を変更"
                    aria-valuemin={20}
                    aria-valuemax={80}
                    aria-valuenow={Math.round(videoShare)}
                    tabIndex={0}
                    title="ドラッグして幅を変更"
                    className="group relative flex w-4 shrink-0 cursor-col-resize touch-none items-center justify-center"
                    onPointerDown={startSplitDrag}
                    onPointerMove={moveSplitDrag}
                    onPointerUp={endSplitDrag}
                    onPointerCancel={endSplitDrag}
                    onKeyDown={nudgeSplit}
                  >
                    <span className="absolute inset-y-2 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-gray-200" />
                    <span className={`relative h-12 w-1.5 rounded-full bg-blue-500 ${
                      splitDragging ? '' : 'group-hover:w-2'
                    }`} />
                  </div>
                )}
                {viewMode === 'split' && (
                  <div
                    ref={textScrollRef}
                    className={`min-h-0 min-w-0 overflow-y-auto rounded-xl bg-white p-6 text-gray-800 ${splitDragging ? 'pointer-events-none' : ''}`}
                    style={{ flex: `${100 - videoShare} 1 0` }}
                    onClickCapture={closeSections}
                  >
                    {(loading || textLoading) && <p className="text-sm text-gray-500">読み込み中...</p>}
                    {!loading && !textLoading && !selectedSection?.textFileKey && (
                      <p className="text-sm text-gray-500">このセクションに教科書はありません。</p>
                    )}
                    {!loading && !textLoading && selectedSection?.textFileKey && !textContent && (
                      <p className="text-sm text-gray-500">教科書を表示できませんでした。</p>
                    )}
                    {!loading && !textLoading && textContent && (
                      <MarkdownRenderer content={textContent} scrollContainerRef={textScrollRef} />
                    )}
                  </div>
                )}
              </div>
            )}
            {viewMode === 'text' && (
              <div ref={textScrollRef} className="h-full overflow-y-auto rounded-xl bg-white p-6 text-gray-800" onClickCapture={closeSections}>
                {(loading || textLoading) && <p className="text-sm text-gray-500">読み込み中...</p>}
                {!loading && !textLoading && !selectedSection?.textFileKey && (
                  <p className="text-sm text-gray-500">このセクションに教科書はありません。</p>
                )}
                {!loading && !textLoading && selectedSection?.textFileKey && !textContent && (
                  <p className="text-sm text-gray-500">教科書を表示できませんでした。</p>
                )}
                {!loading && !textLoading && textContent && (
                  <MarkdownRenderer content={textContent} scrollContainerRef={textScrollRef} />
                )}
              </div>
            )}
          </div>
        </section>
        <aside
          ref={aiAsideRef}
          className={`relative h-full shrink-0 overflow-hidden bg-white ${
            aiDragging ? '' : 'transition-[width] duration-300 ease-out'
          } ${aiOpen ? 'border-l border-gray-200' : ''}`}
          style={{ width: aiOpen ? aiPanelWidth : 0 }}
        >
          {aiOpen && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="AIへの質問の幅を変更"
              aria-valuemin={260}
              aria-valuenow={Math.round(aiPanelWidth)}
              tabIndex={0}
              title="ドラッグして幅を変更"
              className="group absolute bottom-0 left-0 top-0 z-20 flex w-4 cursor-col-resize touch-none items-center justify-center"
              onPointerDown={startAiDrag}
              onPointerMove={moveAiDrag}
              onPointerUp={endAiDrag}
              onPointerCancel={endAiDrag}
              onKeyDown={nudgeAiWidth}
            >
              <span className="absolute inset-y-2 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-gray-200" />
              <span className={`relative h-12 w-1.5 rounded-full bg-blue-500 ${
                aiDragging ? '' : 'group-hover:w-2'
              }`} />
            </div>
          )}
          <div
            className={`flex h-full flex-col pl-2 ${aiOpen ? '' : 'pointer-events-none'}`}
            style={{ width: aiPanelWidth }}
          >
            <div className="px-4 pb-2 pt-4">
              <p className="text-sm font-semibold text-gray-800">AIへの質問</p>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4">
              {aiMessages.length === 0 && (
                <p className="text-sm text-gray-500">このレッスンについて質問できます。</p>
              )}
              {aiMessages.map((message, index) => (
                <p
                  key={`${message.role}-${index}`}
                  className={`whitespace-pre-wrap text-sm leading-relaxed ${
                    message.role === 'user' ? 'text-gray-800' : 'text-gray-600'
                  }`}
                >
                  {message.text}
                </p>
              ))}
              {aiLoading && <p className="text-sm text-gray-500">回答を考えています...</p>}
            </div>
            <form
              className="flex gap-2 px-4 py-3"
              onSubmit={(event) => {
                event.preventDefault();
                askAi();
              }}
            >
              <input
                type="text"
                value={aiInput}
                onChange={(event) => setAiInput(event.target.value)}
                placeholder="質問を入力"
                disabled={!aiOpen}
                className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800"
              />
              <button
                type="submit"
                className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                disabled={!aiOpen || aiLoading || aiInput.trim() === ''}
              >
                送信
              </button>
            </form>
            {aiOpen && (
              <button
                type="button"
                className="ml-auto flex h-12 w-12 shrink-0 items-center justify-center bg-blue-500 text-xl font-bold text-white"
                onClick={() => setAiOpen(false)}
                aria-expanded="true"
                aria-label="AIへの質問を閉じる"
              >
                {'>'}
              </button>
            )}
          </div>
        </aside>
        {!aiOpen && (
          <button
            type="button"
            className="absolute bottom-0 right-0 z-10 flex h-12 w-12 items-center justify-center bg-blue-500 text-xl font-bold text-white"
            onClick={toggleAiPanel}
            aria-expanded="false"
            aria-label="AIへの質問を表示する"
          >
            {'<'}
          </button>
        )}
      </div>
      <UploadModal
        isOpen={showUpload}
        onClose={() => setShowUpload(false)}
        onFileUpload={handleFileUpload}
      />
    </div>
  );
};

export default StudentLearningPage;
