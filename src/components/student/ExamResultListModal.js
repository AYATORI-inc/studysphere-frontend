import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../config/apiConfig';
import {
  orderedSectionNames,
  sectionNameForNumber,
  sectionNumberFromMarkdown,
} from '../../utils/examSectionName';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
  'Content-Type': 'application/json',
});

const namesOnLesson = (lesson) => {
  if (!Array.isArray(lesson?.sections) || lesson.sections.length === 0) return [];
  return lesson.sections.map((section) => String(section.label || '').trim()).filter(Boolean);
};

const fetchSectionNames = async (lesson) => {
  const ready = namesOnLesson(lesson);
  if (ready.length > 0) return ready;
  const response = await fetch(
    `${API_BASE_URL}/api/lesson-text-video-links/lesson/${lesson.id}`,
    { headers: authHeaders() }
  );
  if (!response.ok) return [];
  const data = await response.json();
  return orderedSectionNames(data.data);
};

const fetchExamMarkdown = async (key) => {
  const response = await fetch(
    `${API_BASE_URL}/api/test/learning/exam-result-detail?key=${encodeURIComponent(key)}`,
    { headers: authHeaders() }
  );
  if (!response.ok) throw new Error('試験結果詳細の取得に失敗しました');
  const data = await response.json();
  if (!data.success) throw new Error(data.message || '試験結果詳細の取得に失敗しました');
  return data.data?.content || '';
};

const ExamResultListModal = ({ isOpen, onClose, lesson, onViewDetail }) => {
  const [examResults, setExamResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen || !lesson?.id) return undefined;
    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const [response, names] = await Promise.all([
          fetch(
            `${API_BASE_URL}/api/test/learning/exam-results/${lesson.id}`,
            { headers: authHeaders() }
          ),
          fetchSectionNames(lesson),
        ]);
        if (!response.ok) throw new Error('試験結果の取得に失敗しました');
        const data = await response.json();
        if (!data.success) throw new Error(data.message || '試験結果の取得に失敗しました');
        const results = Array.isArray(data.data) ? data.data : [];
        const pending = results.map((result) => (
          result.testType === 'section'
            ? { ...result, sectionName: '', sectionNameState: 'loading' }
            : result
        ));
        if (cancelled) return;
        setExamResults(pending);
        setLoading(false);

        const named = await Promise.all(pending.map(async (result) => {
          if (result.testType !== 'section' || !result.key) return result;
          try {
            const markdown = await fetchExamMarkdown(result.key);
            const number = sectionNumberFromMarkdown(markdown);
            const sectionName = sectionNameForNumber(names, number);
            return {
              ...result,
              sectionNumber: number,
              sectionName,
              sectionNameState: sectionName ? 'ready' : 'missing',
            };
          } catch (nameError) {
            console.error('セクション名の取得に失敗しました:', nameError);
            return { ...result, sectionName: '', sectionNameState: 'missing' };
          }
        }));
        if (!cancelled) setExamResults(named);
      } catch (loadError) {
        console.error('試験結果一覧取得エラー:', loadError);
        if (!cancelled) {
          setError(loadError.message || '試験結果の取得に失敗しました');
          setLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, lesson]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-gray-800">テスト結果</h2>
            {lesson?.title && (
              <p className="mt-1 text-sm text-gray-600">{lesson.title}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-gray-500 hover:text-gray-800"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {loading && <p className="text-sm text-gray-500">読み込み中...</p>}

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
          )}

          {!loading && !error && examResults.length === 0 && (
            <p className="text-sm text-gray-500">テスト結果はありません。</p>
          )}

          {!loading && !error && examResults.length > 0 && (
            <div className="space-y-3">
              {examResults.map((result, index) => (
                <div
                  key={result.key || index}
                  className="rounded-xl border border-gray-200 bg-gray-100 p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-800">
                        {result.testType === 'lesson' ? '総合テスト' : 'セクションテスト'}
                      </span>
                      {result.testType === 'section' && result.sectionName && (
                        <p className="mt-2 text-sm font-medium text-gray-800">{result.sectionName}</p>
                      )}
                      {result.testType === 'section' && result.sectionNameState === 'loading' && (
                        <p className="mt-2 text-sm text-gray-500">セクション名を確認しています</p>
                      )}
                      <p className="mt-2 text-sm text-gray-600">受験日時 {result.displayTime}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewDetail(result)}
                      className="shrink-0 self-start rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600"
                    >
                      詳細を見る
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-gray-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExamResultListModal;
