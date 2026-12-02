import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import MultipleChoiceTest from '../components/learning/MultipleChoiceTest';
import { useAuth } from '../components/contexts/AuthContext';
import { useStudentGuard } from '../utils/hooks/useAuthGuard';
import { API_BASE_URL } from '../config/apiConfig';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
  'Content-Type': 'application/json',
});

const fileBaseName = (key) => {
  if (!key) return '';
  const name = String(key).split('/').pop() || '';
  try {
    return decodeURIComponent(name);
  } catch (error) {
    return name;
  }
};

const sectionLabel = (section) => {
  const title = String(section.section_title || section.video_title || '').trim();
  if (title) return title;
  const file = fileBaseName(section.text_file_key);
  return file.replace(/\.md$/i, '').trim();
};

const fileTypeOf = (name, explicit) => {
  if (explicit) return explicit;
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.rtf')) return 'application/rtf';
  if (lower.endsWith('.txt')) return 'text/plain';
  return 'text/plain';
};

const SAMPLE_QUESTION = /学習コンテンツ(の内容|に記載されている具体的な内容)について、正しい選択肢を選んでください。?/;
const SAMPLE_OPTION = /^学習コンテンツに記載されている(具体的な)?内容[A-D]$/;
const TEST_ATTEMPTS = 3;

const hasUnpairedMark = (text) => (
  [['（', '）'], ['「', '」'], ['『', '』']].some(([open, close]) => {
    const opens = text.split(open).length - 1;
    const closes = text.split(close).length - 1;
    return opens !== closes;
  })
);

const isCutText = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return true;
  return /[（「『“"']$/.test(text) || hasUnpairedMark(text);
};

const testProblem = (data, expectedCount) => {
  const questions = data?.questions;
  if (!Array.isArray(questions) || questions.length !== expectedCount) {
    const actual = Array.isArray(questions) ? questions.length : 0;
    return `問題数が${actual}問で、${expectedCount}問に足りません`;
  }
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    const label = `問題${index + 1}`;
    const text = String(question?.question ?? '').trim();
    if (!text || SAMPLE_QUESTION.test(text)) return `${label}がサンプル問題です`;
    if (isCutText(text)) return `${label}の文が途中で切れています`;
    if (!Array.isArray(question.options) || question.options.length !== 4) {
      return `${label}の選択肢が欠けています`;
    }
    if (question.options.some((option) => SAMPLE_OPTION.test(String(option).trim()) || isCutText(option))) {
      return `${label}の選択肢が欠けています`;
    }
    const answer = Number(question.correctAnswer);
    if (!Number.isInteger(answer) || answer < 0 || answer > 3) return `${label}の正解が不正です`;
  }
  return '';
};

const requestUsableTest = async ({ body, expectedCount, cacheKey, active, setStatus }) => {
  let lastProblem = '';
  for (let attempt = 1; attempt <= TEST_ATTEMPTS; attempt += 1) {
    if (!active()) return null;
    setStatus(attempt === 1 ? 'テスト作成中' : '問題が途中で欠けていたため、作り直しています');
    const response = await fetch(`${API_BASE_URL}/api/test/learning/generate-test`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!active()) return null;
    if (!response.ok || !result.success || !result.data) {
      throw new Error(result.message || 'テストの作成に失敗しました。');
    }
    const problem = testProblem(result.data, expectedCount);
    if (!problem) {
      if (cacheKey) sessionStorage.setItem(cacheKey, JSON.stringify(result.data));
      return result.data;
    }
    lastProblem = problem;
    if (cacheKey) sessionStorage.removeItem(cacheKey);
    console.warn('生成されたテストを破棄して作り直します:', problem);
  }
  throw new Error(`問題が途中で欠けたため、テストを表示できませんでした（${lastProblem}）。`);
};

const LESSON_QUESTION_COUNT = 30;

const readCachedTest = (cacheKey, expectedCount) => {
  const raw = sessionStorage.getItem(cacheKey);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!testProblem(data, expectedCount)) return data;
  } catch (error) {
    console.warn('保存済みのテストを読めませんでした:', error);
  }
  sessionStorage.removeItem(cacheKey);
  return null;
};

const readExtractedText = async (response) => {
  if (!response.ok) return '';
  const raw = await response.text();
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return raw;
  try {
    const data = JSON.parse(trimmed);
    const payload = data?.data;
    return (typeof payload === 'string' ? payload : '')
      || payload?.text
      || payload?.textContent
      || data?.text
      || '';
  } catch (error) {
    return raw;
  }
};

const StudentSectionTestPage = ({ variant = 'section' }) => {
  const isLessonTest = variant === 'lesson';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isPreview = searchParams.get('preview') === '1';
  const { currentUser } = useStudentGuard({ allowPreview: isPreview });
  const { logout } = useAuth();
  const lessonId = Number(searchParams.get('lesson'));
  const sectionIndex = Number(searchParams.get('section'));
  const courseFromQuery = Number(searchParams.get('course'));
  const [courseFromLesson, setCourseFromLesson] = useState(null);
  const courseId = Number.isInteger(courseFromQuery) && courseFromQuery > 0
    ? courseFromQuery
    : courseFromLesson;
  const [lessonTitle, setLessonTitle] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [files, setFiles] = useState([]);
  const [creating, setCreating] = useState(false);
  const [statusText, setStatusText] = useState('テスト作成中');
  const [testData, setTestData] = useState(null);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!isPreview && !currentUser?.id) return undefined;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const active = () => requestIdRef.current === requestId;

    const load = async () => {
      setError(null);
      setTestData(null);
      setCreating(false);
      setStatusText('テスト作成中');
      setFiles([]);
      setSectionName('');
      setLessonTitle('');
      setCourseFromLesson(null);

      if (!Number.isInteger(lessonId) || lessonId < 1 || (!isLessonTest && (!Number.isInteger(sectionIndex) || sectionIndex < 0))) {
        setError(isLessonTest ? 'レッスンが指定されていません。' : 'レッスンまたはセクションが指定されていません。');
        return;
      }

      try {
        if (isLessonTest) {
          const [linksResponse, filesResponse, lessonResponse] = await Promise.all([
            fetch(`${API_BASE_URL}/api/lesson-text-video-links/lesson/${lessonId}`, { headers: authHeaders() }),
            fetch(`${API_BASE_URL}/api/lesson-text-files/lesson/${lessonId}`, { headers: authHeaders() }),
            fetch(`${API_BASE_URL}/api/learning/lesson/${lessonId}/content`, { headers: authHeaders() }),
          ]);
          if (!active()) return;
          if (!linksResponse.ok) throw new Error('セクション一覧の取得に失敗しました。');
          if (!filesResponse.ok) throw new Error('対象ファイルの取得に失敗しました。');

          const linksJson = await linksResponse.json();
          const links = Array.isArray(linksJson.data) ? linksJson.data : [];
          const sections = [...links]
            .sort((left, right) => Number(left.link_order || 0) - Number(right.link_order || 0))
            .filter((section) => sectionLabel(section));
          const filesJson = await filesResponse.json();
          const textFiles = Array.isArray(filesJson.data) ? filesJson.data : [];
          let lessonJson = {};
          if (lessonResponse.ok) {
            const parsedLesson = await lessonResponse.json();
            lessonJson = parsedLesson.data || {};
            if (active()) {
              setLessonTitle(lessonJson.title || '');
              const foundCourseId = Number(lessonJson.course_id);
              if (Number.isInteger(foundCourseId) && foundCourseId > 0) {
                setCourseFromLesson(foundCourseId);
              }
            }
          }

          const describeFile = (key, explicitType) => {
            const matched = textFiles.find((file) => (
              file.s3_key === key
              || fileBaseName(file.s3_key).toLowerCase() === fileBaseName(key).toLowerCase()
            ));
            return {
              key,
              name: matched?.file_name || fileBaseName(key),
              fileType: explicitType || matched?.file_type || '',
            };
          };
          const targetFiles = [];
          const seen = new Set();
          const addFile = (key, explicitType) => {
            const nameKey = fileBaseName(key).trim().toLowerCase();
            if (!key || !nameKey || seen.has(nameKey)) return;
            seen.add(nameKey);
            targetFiles.push(describeFile(key, explicitType));
          };
          sections.forEach((section) => addFile(section.text_file_key, section.file_type));
          textFiles.forEach((file) => addFile(file.s3_key, file.file_type));
          if (!active()) return;
          if (targetFiles.length === 0) {
            setError('このレッスンに対象ファイルがありません。');
            return;
          }
          setFiles(targetFiles);

          const cacheKey = `test_data_lesson_${lessonId}`;
          const cached = readCachedTest(cacheKey, LESSON_QUESTION_COUNT);
          if (cached) {
            setTestData(cached);
            return;
          }

          setCreating(true);
          const parts = await Promise.all(targetFiles.map(async (file) => {
            const textResponse = await fetch(
              `${API_BASE_URL}/api/test/learning/extract-text?s3Key=${encodeURIComponent(file.key)}`,
              { headers: authHeaders() }
            );
            const text = await readExtractedText(textResponse);
            return text.trim() ? `## ${file.name}\n\n${text.trim()}` : '';
          }));
          const textContent = parts.filter(Boolean).join('\n\n');
          if (!active()) return;
          if (!textContent.trim()) throw new Error('対象ファイルから本文を取得できませんでした。');

          const data = await requestUsableTest({
            body: {
              type: 'lesson',
              lessonId,
              lessonTitle: lessonJson.title || `第${lessonId}回`,
              lessonDescription: lessonJson.description || '',
              textContent,
              fileType: 'text/plain',
              fileName: targetFiles.map((file) => file.name).join(', '),
              questionCount: LESSON_QUESTION_COUNT,
            },
            expectedCount: LESSON_QUESTION_COUNT,
            cacheKey,
            active,
            setStatus: (text) => {
              if (active()) setStatusText(text);
            },
          });
          if (!active() || !data) return;
          setTestData(data);
          return;
        }

        const [linksResponse, filesResponse, lessonResponse] = await Promise.all([
          fetch(`${API_BASE_URL}/api/lesson-text-video-links/lesson/${lessonId}`, { headers: authHeaders() }),
          fetch(`${API_BASE_URL}/api/lesson-text-files/lesson/${lessonId}`, { headers: authHeaders() }),
          fetch(`${API_BASE_URL}/api/learning/lesson/${lessonId}/content`, { headers: authHeaders() }),
        ]);
        if (!active()) return;
        if (!linksResponse.ok) throw new Error('セクション一覧の取得に失敗しました。');

        const linksJson = await linksResponse.json();
        const links = Array.isArray(linksJson.data) ? linksJson.data : [];
        const sections = [...links]
          .sort((left, right) => Number(left.link_order || 0) - Number(right.link_order || 0))
          .filter((section) => sectionLabel(section));

        let lessonJson = {};
        if (lessonResponse.ok) {
          const parsedLesson = await lessonResponse.json();
          lessonJson = parsedLesson.data || {};
          if (active()) {
            setLessonTitle(lessonJson.title || '');
            const foundCourseId = Number(lessonJson.course_id);
            if (Number.isInteger(foundCourseId) && foundCourseId > 0) {
              setCourseFromLesson(foundCourseId);
            }
          }
        }

        let textFiles = [];
        if (filesResponse.ok) {
          const filesJson = await filesResponse.json();
          textFiles = Array.isArray(filesJson.data) ? filesJson.data : [];
        }

        const describeFile = (key, explicitType) => {
          const matched = textFiles.find((file) => (
            file.s3_key === key
            || fileBaseName(file.s3_key).toLowerCase() === fileBaseName(key).toLowerCase()
          ));
          return {
            key,
            name: matched?.file_name || fileBaseName(key),
            fileType: explicitType || matched?.file_type || '',
          };
        };

        const section = sections[sectionIndex];
        if (!section) {
          setError('指定されたセクションが見つかりません。');
          return;
        }

        const name = sectionLabel(section);
        setSectionName(name);

        const key = section.text_file_key || '';
        if (!key) {
          setError('このセクションに対象ファイルがありません。');
          return;
        }

        const described = describeFile(key, section.file_type);
        const displayName = described.name;
        const targetFiles = [described];
        setFiles(targetFiles);
        setCreating(true);

        const textResponse = await fetch(
          `${API_BASE_URL}/api/test/learning/extract-text?s3Key=${encodeURIComponent(key)}`,
          { headers: authHeaders() }
        );
        const textContent = await readExtractedText(textResponse);
        if (!active()) return;
        if (!textContent.trim()) throw new Error('対象ファイルから本文を取得できませんでした。');

        const data = await requestUsableTest({
          body: {
            type: 'section',
            lessonId,
            sectionIndex,
            sectionTitle: name,
            sectionDescription: section.section_description || section.video_description || 'セクションの説明',
            textContent,
            fileType: fileTypeOf(displayName, targetFiles[0].fileType),
            fileName: displayName,
            questionCount: 10,
          },
          expectedCount: 10,
          cacheKey: `test_data_${lessonId}_${sectionIndex}`,
          active,
          setStatus: (text) => {
            if (active()) setStatusText(text);
          },
        });
        if (!active() || !data) return;
        setTestData(data);
      } catch (loadError) {
        console.error('セクションテストの作成に失敗しました:', loadError);
        if (active()) setError(loadError.message || 'テストの作成に失敗しました。');
      } finally {
        if (active()) setCreating(false);
      }
    };

    load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [currentUser?.id, isLessonTest, isPreview, lessonId, sectionIndex]);

  const returnToLearning = () => {
    if (!courseId || !Number.isInteger(lessonId) || lessonId < 1) {
      navigate(-1);
      return;
    }
    const params = new URLSearchParams({
      course: String(courseId),
      lesson: String(lessonId),
    });
    if (!isLessonTest && Number.isInteger(sectionIndex) && sectionIndex >= 0) {
      params.set('section', String(sectionIndex));
    }
    navigate(`/student/enhanced-learning?${params.toString()}`);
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

  const handleTestComplete = async (submissionData) => {
    if (isPreview) {
      window.alert('プレビューでは提出できません。');
      return;
    }
    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/learning/test/submit`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          lessonId,
          ...(isLessonTest ? {} : { sectionIndex }),
          testType: isLessonTest ? 'lesson' : 'section',
          answers: submissionData.answers,
          testData,
          shuffledQuestions: submissionData.shuffledQuestions,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'テスト結果の提出に失敗しました');
      }
      navigate('/student/test-result', {
        state: {
          testType: isLessonTest ? 'lesson' : 'section',
          lessonId,
          courseId,
          ...(isLessonTest ? {} : { sectionIndex }),
          lessonTitle: lessonTitle || `第${lessonId}回`,
          ...(isLessonTest ? {} : { sectionTitle: sectionName || `セクション${sectionIndex + 1}` }),
          answers: submissionData.answers,
          testData,
          shuffledQuestions: submissionData.shuffledQuestions,
          score: result.data?.score || 0,
          totalQuestions: testData.questions.length,
          examResultId: result.data?.examResultId,
          s3Key: result.data?.s3Key,
        },
      });
    } catch (submitError) {
      console.error('テスト提出エラー:', submitError);
      window.alert(`テストの提出に失敗しました: ${submitError.message}`);
      setIsSubmitting(false);
    }
  };

  if (!isPreview && !currentUser) {
    return (
      <div className="student-shell min-h-screen bg-gradient-to-br from-blue-50 to-cyan-50 flex items-center justify-center">
        <div className="text-blue-600 text-xl font-semibold">認証中...</div>
      </div>
    );
  }

  return (
    <div className="student-shell min-h-screen bg-gradient-to-br from-blue-50 to-cyan-50 flex flex-col">
      <div className="student-chrome bg-gradient-to-r from-blue-500 to-cyan-600 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white">
                <Link to="/student/dashboard" className="hover:underline" title="ダッシュボードへ戻る">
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
                  if (!isPreview) navigate('/student/account');
                }}
                title={isPreview ? '閲覧用ユーザー' : 'アカウント情報'}
              >
                {isPreview ? '閲覧用ユーザー' : `${currentUser?.name || ''}さん`}
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg font-medium text-white bg-white/15 hover:bg-white/25 transition-colors"
                onClick={isPreview ? () => navigate('/instructor/dashboard') : handleLogout}
                title={isPreview ? 'スタッフ画面へ戻る' : 'ログアウト'}
              >
                {isPreview ? 'スタッフ画面へ戻る' : 'ログアウト'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="flex-1 w-full py-8">
        <div className="max-w-4xl mx-auto px-6">
          <button
            type="button"
            className="mb-4 text-sm font-medium text-blue-600 hover:underline"
            onClick={returnToLearning}
          >
            学習画面に戻る
          </button>
          <h2 className="text-2xl font-bold text-gray-800">{isLessonTest ? 'レッスンテスト' : 'セクションテスト'}</h2>
          {!isLessonTest && lessonTitle && (
            <p className="mt-1 text-sm text-gray-500">{lessonTitle}</p>
          )}
          <p className="mt-2 text-lg font-semibold text-gray-800">
            {(isLessonTest ? lessonTitle : sectionName) || (error ? '' : '読み込み中...')}
          </p>

          <label className="mt-6 block">
            <span className="mb-2 block text-sm font-semibold text-gray-700">対象ファイル</span>
            {files.length === 1 ? (
              <p className="truncate rounded-lg border border-gray-300 bg-white px-3 text-sm leading-6 text-gray-800">
                {files[0].name}
              </p>
            ) : (
              <div
                className="h-12 overflow-y-scroll rounded-lg border border-gray-300 bg-white px-3 text-sm leading-6 text-gray-800 [scrollbar-gutter:stable] [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-400 [&::-webkit-scrollbar-track]:bg-gray-100"
                role="listbox"
                aria-label="対象ファイル"
              >
                {files.length === 0 && (
                  <div role="option" aria-selected="false">対象ファイルはありません</div>
                )}
                {files.map((file) => (
                  <div key={file.key} role="option" aria-selected="true" className="truncate">
                    {file.name}
                  </div>
                ))}
              </div>
            )}
          </label>

          {creating && !isLessonTest && (
            <div className="mt-6 flex items-center gap-3 text-blue-600">
              <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-blue-600" />
              <p className="text-lg font-semibold">{statusText}</p>
            </div>
          )}

          {error && (
            <div className="mt-6 rounded-xl border border-red-200 bg-white p-6 text-center">
              <p className="text-red-600">{error}</p>
              <button
                type="button"
                className="mt-4 rounded-lg bg-blue-500 px-6 py-2 font-medium text-white hover:bg-blue-600"
                onClick={() => window.location.reload()}
              >
                再読み込み
              </button>
            </div>
          )}
        </div>

        {isLessonTest && !testData && !error && (
          <div className="max-w-4xl mx-auto p-6">
            <div className="bg-white rounded-2xl shadow-xl p-8">
              <div className="mb-8 flex items-start justify-between gap-6">
                <p className="flex items-center gap-3 text-left text-lg text-gray-600">
                  <span className="h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
                  {statusText === 'テスト作成中' ? 'テストを作成しています。' : statusText}
                </p>
                <button
                  type="button"
                  disabled
                  className="shrink-0 cursor-not-allowed rounded-xl bg-gradient-to-r from-blue-500 to-cyan-600 px-8 py-4 text-lg font-semibold text-white opacity-60"
                >
                  テストを開始する
                </button>
              </div>
              <section>
                <h3 className="text-lg font-bold text-gray-800">テストの詳細</h3>
                <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                    <dt className="text-sm text-gray-500">問題数</dt>
                    <dd className="mt-1 text-lg font-semibold text-gray-800">30問</dd>
                  </div>
                  <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                    <dt className="text-sm text-gray-500">形式</dt>
                    <dd className="mt-1 text-lg font-semibold text-gray-800">4択問題（選択クリック）</dd>
                  </div>
                </dl>
              </section>
              <section className="mt-8">
                <h3 className="text-lg font-bold text-gray-800">注意事項</h3>
                <ul className="mt-4 list-disc space-y-2 rounded-xl border border-gray-200 bg-gray-50 px-8 py-3 text-gray-800">
                  <li>各問題の選択肢をクリックして回答してください</li>
                  <li>回答は自動保存されます</li>
                  <li>不合格の場合は再受験可能です</li>
                </ul>
              </section>
            </div>
          </div>
        )}

        {testData && (
          <MultipleChoiceTest
            testData={testData}
            onAnswerChange={() => {}}
            onComplete={handleTestComplete}
            isSubmitting={isSubmitting}
            hideIntroTitle
          />
        )}
      </main>
    </div>
  );
};

export default StudentSectionTestPage;
