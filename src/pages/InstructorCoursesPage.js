import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import InstructorHeader from '../components/InstructorHeader';
import { useInstructorGuard } from '../utils/hooks/useAuthGuard';
import { apiGet, getSatelliteAvailableCourses } from '../utils/api';

const asList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const resolveSatellite = (currentUser) => {
  const savedSatellite = sessionStorage.getItem('selectedSatellite');
  if (savedSatellite) {
    try {
      const parsed = JSON.parse(savedSatellite);
      if (parsed?.id) return parsed;
    } catch (error) {
      console.error('学習コース確認: 拠点情報のパースエラー:', error);
    }
  }
  if (currentUser?.satellite_id) {
    return {
      id: currentUser.satellite_id,
      name: currentUser.satellite_name,
      company_id: currentUser.company_id,
      company_name: currentUser.company_name,
    };
  }
  return null;
};

const InstructorCoursesPage = () => {
  const { currentUser } = useInstructorGuard();
  const [localUser, setLocalUser] = useState(null);
  const [courses, setCourses] = useState([]);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('card');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!currentUser) return;
    const locationToUse = resolveSatellite(currentUser);
    if (locationToUse) {
      sessionStorage.setItem('selectedSatellite', JSON.stringify(locationToUse));
    }
    setLocalUser({
      ...currentUser,
      location: locationToUse || currentUser.location,
      satellite_id: locationToUse?.id || currentUser.satellite_id,
      satellite_name: locationToUse?.name || currentUser.satellite_name,
      company_id: locationToUse?.company_id || currentUser.company_id,
      company_name: locationToUse?.company_name || currentUser.company_name,
    });
  }, [currentUser]);

  const load = useCallback(async (satelliteId) => {
    const [availablePayload, coursesPayload] = await Promise.all([
      getSatelliteAvailableCourses(satelliteId),
      apiGet(`/api/courses?satelliteId=${encodeURIComponent(satelliteId)}`).catch(() => null),
    ]);

    const availableCourses = asList(availablePayload);
    const orderById = new Map(
      asList(coursesPayload).map((course) => [String(course.id), Number(course.order_index) || 0])
    );

    // available-courses は SQL 上 order_index 順だが、レスポンスに order_index が無い。
    // /api/courses 側の順序を補完し、画面側でも同じ順で並べる。
    const withOrder = availableCourses.map((course, index) => ({
      ...course,
      order_index: orderById.has(String(course.id))
        ? orderById.get(String(course.id))
        : index,
    }));

    setCourses(withOrder);
  }, []);

  useEffect(() => {
    if (!localUser?.satellite_id) return;
    let cancelled = false;

    const run = async () => {
      try {
        setLoading(true);
        setError('');
        await load(localUser.satellite_id);
      } catch (loadError) {
        if (cancelled) return;
        console.error('学習コース確認の取得に失敗:', loadError);
        setError('コース一覧を取得できませんでした。');
        setCourses([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [localUser?.satellite_id, load]);

  const handleLocationChange = (newLocation) => {
    sessionStorage.setItem('selectedSatellite', JSON.stringify(newLocation));
    const updatedUser = {
      ...localUser,
      satellite_id: newLocation.id,
      satellite_name: newLocation.name,
      company_id: newLocation.company_id,
      company_name: newLocation.company_name,
      location: newLocation,
    };
    setLocalUser(updatedUser);
    localStorage.setItem('currentUser', JSON.stringify(updatedUser));
    window.dispatchEvent(new CustomEvent('satelliteChanged', {
      detail: { newLocation },
    }));
  };

  const visibleCourses = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase('ja');
    const matched = keyword
      ? courses.filter((course) => {
        const title = (course.title || '').toLocaleLowerCase('ja');
        const description = (course.description || '').toLocaleLowerCase('ja');
        const category = (course.category || '').toLocaleLowerCase('ja');
        return title.includes(keyword) || description.includes(keyword) || category.includes(keyword);
      })
      : courses;

    return [...matched].sort((left, right) => {
      const order = (Number(left.order_index) || 0) - (Number(right.order_index) || 0);
      if (order !== 0) return order;
      return (left.title || '').localeCompare(right.title || '', 'ja');
    });
  }, [courses, query]);

  if (!currentUser || !localUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <InstructorHeader user={localUser} onLocationChange={handleLocationChange} />
      <main className="mx-auto max-w-7xl px-6 py-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-indigo-700">学習</p>
            <h1 className="mt-1 text-3xl font-bold text-gray-900">学習コース確認</h1>
            <p className="mt-2 text-gray-600">拠点で使えるコースを確認し、受講者を管理します。</p>
          </div>
          <Link
            to="/instructor/dashboard"
            className="self-start text-sm text-indigo-700 underline underline-offset-4 hover:text-indigo-900"
          >
            ダッシュボードに戻る
          </Link>
        </div>

        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="block w-full max-w-md">
            <span className="sr-only">コースを探す</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="コース名、説明、カテゴリで探す"
              className="w-full rounded-xl border border-indigo-200 bg-white px-4 py-3 text-gray-900 outline-none focus:border-indigo-400"
            />
          </label>
          <div className="inline-flex self-start rounded-lg border border-indigo-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`rounded-md px-3 py-2 text-sm font-medium ${
                viewMode === 'card'
                  ? 'bg-indigo-600 text-white'
                  : 'text-indigo-700 hover:bg-indigo-50'
              }`}
            >
              カード表示
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded-md px-3 py-2 text-sm font-medium ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white'
                  : 'text-indigo-700 hover:bg-indigo-50'
              }`}
            >
              一覧表示
            </button>
          </div>
        </div>

        {loading && <p className="mt-6 text-gray-600">読み込み中...</p>}
        {!loading && error && <p className="mt-6 text-red-700">{error}</p>}

        {!loading && !error && (
          <>
            <p className="mt-4 text-sm text-gray-600">{visibleCourses.length}件</p>
            {courses.length === 0 ? (
              <p className="mt-6 text-gray-600">コースはありません。</p>
            ) : visibleCourses.length === 0 ? (
              <p className="mt-6 text-gray-600">該当するコースはありません。</p>
            ) : viewMode === 'card' ? (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visibleCourses.map((course) => (
                  <Link
                    key={course.id}
                    to={`/instructor/courses/${course.id}`}
                    className="relative block overflow-hidden rounded-sm border border-[#e4d7a8] bg-[#fffdf6] shadow-[3px_4px_0_rgba(90,70,20,0.08)] hover:border-[#d9c98a]"
                  >
                    <div className="h-3 bg-[#f6e7b2]" />
                    <div className="pointer-events-none absolute bottom-0 left-8 top-3 w-px bg-red-300/80" />
                    <div className="px-4 pb-4 pl-12 text-sm">
                      <h2 className="flex min-h-9 items-center border-b border-[#d9c98a] py-2 font-serif text-lg font-bold text-gray-900">
                        {course.title || '名称未設定'}
                      </h2>
                      <dl>
                        <div className="flex h-9 items-center gap-3 border-b border-[#eadcab]">
                          <dt className="w-24 shrink-0 text-gray-500">カテゴリ</dt>
                          <dd className={course.category === '必修科目' ? 'font-medium text-red-700' : 'text-gray-800'}>
                            {course.category || '-'}
                          </dd>
                        </div>
                        <div className="flex h-9 items-center gap-3 border-b border-[#eadcab]">
                          <dt className="w-24 shrink-0 text-gray-500">レッスン数</dt>
                          <dd className="text-gray-800">{course.lesson_count || 0}</dd>
                        </div>
                      </dl>
                      <p className="mt-3 line-clamp-3 text-gray-700">
                        {course.description || '説明なし'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-2xl border border-indigo-100 bg-white shadow-sm">
                <table className="min-w-full border-collapse text-sm">
                  <thead className="bg-indigo-50 text-left text-indigo-900">
                    <tr>
                      <th className="px-4 py-3 font-semibold">コース名</th>
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">カテゴリ</th>
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">レッスン数</th>
                      <th className="px-4 py-3 font-semibold">説明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleCourses.map((course) => (
                      <tr key={course.id} className="border-t border-indigo-50 hover:bg-indigo-50/40">
                        <td className="px-4 py-3">
                          <Link
                            to={`/instructor/courses/${course.id}`}
                            className="font-semibold text-indigo-700 underline underline-offset-4 hover:text-indigo-900"
                          >
                            {course.title || '名称未設定'}
                          </Link>
                        </td>
                        <td className={`whitespace-nowrap px-4 py-3 ${course.category === '必修科目' ? 'font-medium text-red-700' : 'text-gray-700'}`}>
                          {course.category || '-'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-gray-700">
                          {course.lesson_count || 0}
                        </td>
                        <td className="max-w-md px-4 py-3 text-gray-700">
                          <span className="line-clamp-2">{course.description || '説明なし'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default InstructorCoursesPage;
