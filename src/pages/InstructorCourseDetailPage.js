import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import InstructorHeader from '../components/InstructorHeader';
import { useInstructorGuard } from '../utils/hooks/useAuthGuard';
import {
  apiGet,
  bulkAssignCoursesToUsers,
  bulkRemoveCoursesFromUsers,
  getSatelliteUserCourses,
  getSatelliteUsers,
} from '../utils/api';

const asList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const asCourse = (payload) => {
  const course = payload?.data && !Array.isArray(payload.data) ? payload.data : payload;
  if (!course || Array.isArray(course) || !course.id) return null;
  return course;
};

const sortLessons = (items) => [...items].sort((left, right) => {
  const order = (Number(left.order_index) || 0) - (Number(right.order_index) || 0);
  if (order !== 0) return order;
  return (left.title || '').localeCompare(right.title || '', 'ja');
});

const resolveSatellite = (currentUser) => {
  const savedSatellite = sessionStorage.getItem('selectedSatellite');
  if (savedSatellite) {
    try {
      const parsed = JSON.parse(savedSatellite);
      if (parsed?.id) return parsed;
    } catch (error) {
      console.error('学習コース詳細: 拠点情報のパースエラー:', error);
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

const formatDateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
};

const InstructorCourseDetailPage = () => {
  const { courseId } = useParams();
  const { currentUser } = useInstructorGuard();
  const [localUser, setLocalUser] = useState(null);
  const [course, setCourse] = useState(null);
  const [lessons, setLessons] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [satelliteUsers, setSatelliteUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [showDeletes, setShowDeletes] = useState(false);
  const [removingUserId, setRemovingUserId] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [addQuery, setAddQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [addMessage, setAddMessage] = useState('');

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
    const [coursePayload, lessonPayload, userCoursesPayload, usersPayload] = await Promise.all([
      apiGet(`/api/courses/${courseId}`),
      apiGet(`/api/lessons?courseId=${encodeURIComponent(courseId)}`),
      getSatelliteUserCourses(satelliteId),
      getSatelliteUsers(satelliteId),
    ]);

    const found = asCourse(coursePayload);
    if (!found) throw new Error('コースが見つかりません。');

    const courseRows = asList(userCoursesPayload).filter(
      (row) => String(row.course_id) === String(courseId)
    );
    const users = asList(usersPayload).filter((user) => Number(user.role) === 1);

    setCourse(found);
    setLessons(sortLessons(asList(lessonPayload)));
    setEnrollments(courseRows);
    setSatelliteUsers(users);
  }, [courseId]);

  useEffect(() => {
    if (!localUser?.satellite_id || !courseId) return;
    let cancelled = false;

    const run = async () => {
      try {
        setLoading(true);
        setError('');
        await load(localUser.satellite_id);
      } catch (loadError) {
        if (cancelled) return;
        console.error('学習コース詳細の取得に失敗:', loadError);
        setCourse(null);
        setLessons([]);
        setEnrollments([]);
        setSatelliteUsers([]);
        setError(loadError?.message || 'コース情報を取得できませんでした。');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [localUser?.satellite_id, courseId, load]);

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

  const enrolledUserIds = useMemo(
    () => new Set(enrollments.map((row) => String(row.user_id))),
    [enrollments]
  );

  const candidateUsers = useMemo(() => {
    const keyword = addQuery.trim().toLocaleLowerCase('ja');
    return satelliteUsers
      .filter((user) => !enrolledUserIds.has(String(user.id)))
      .filter((user) => {
        if (!keyword) return true;
        const name = (user.name || '').toLocaleLowerCase('ja');
        const loginCode = (user.login_code || '').toLocaleLowerCase('ja');
        return name.includes(keyword) || loginCode.includes(keyword);
      })
      .sort((left, right) => (left.name || '').localeCompare(right.name || '', 'ja'));
  }, [satelliteUsers, enrolledUserIds, addQuery]);

  const openAddModal = () => {
    setSelectedUserIds([]);
    setAddQuery('');
    setAddMessage('');
    setAddOpen(true);
  };

  const toggleUser = (userId) => {
    const key = String(userId);
    setSelectedUserIds((prev) => (
      prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key]
    ));
  };

  const addUsers = async (event) => {
    event.preventDefault();
    if (selectedUserIds.length === 0) {
      setAddMessage('追加する利用者を選んでください。');
      return;
    }

    try {
      setSaving(true);
      setAddMessage('');
      const result = await bulkAssignCoursesToUsers(localUser.satellite_id, {
        userIds: selectedUserIds.map((id) => Number(id)),
        courseIds: [Number(courseId)],
      });
      if (result?.success === false) {
        throw new Error(result.message || '利用者の追加に失敗しました。');
      }
      setAddOpen(false);
      setNoticeIsError(false);
      setNotice(`${selectedUserIds.length}人をこのコースに追加しました。`);
      await load(localUser.satellite_id);
    } catch (assignError) {
      console.error('コース受講者の追加に失敗:', assignError);
      setAddMessage(assignError?.message || '利用者の追加に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const removeUser = async (row) => {
    const name = row.user_name || `利用者ID ${row.user_id}`;
    if (!window.confirm(`${name} をこのコースから外しますか？`)) return;

    try {
      setRemovingUserId(String(row.user_id));
      const result = await bulkRemoveCoursesFromUsers(localUser.satellite_id, {
        userIds: [Number(row.user_id)],
        courseIds: [Number(courseId)],
      });
      if (result?.success === false) {
        throw new Error(result.message || '利用者の削除に失敗しました。');
      }
      setNoticeIsError(false);
      setNotice(`${name} をこのコースから外しました。`);
      await load(localUser.satellite_id);
    } catch (removeError) {
      console.error('コース受講者の削除に失敗:', removeError);
      setNoticeIsError(true);
      setNotice(removeError?.message || '利用者の削除に失敗しました。');
    } finally {
      setRemovingUserId('');
    }
  };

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
        <p>
          <Link to="/instructor/courses" className="text-sm text-indigo-700 underline underline-offset-4">
            コース一覧に戻る
          </Link>
        </p>
        <h1 className="mt-3 text-3xl font-bold text-gray-900">{course?.title || 'コース情報'}</h1>
        <p className="mt-2 text-gray-600">コース内容の確認と、この拠点の受講者管理ができます。</p>
        {notice && (
          <p className={`mt-3 text-sm ${noticeIsError ? 'text-red-700' : 'text-green-700'}`}>{notice}</p>
        )}

        {loading && <p className="mt-6 text-gray-600">読み込み中...</p>}
        {!loading && error && <p className="mt-6 text-red-700">{error}</p>}

        {!loading && !error && course && (
          <div className="mt-6 max-w-5xl space-y-6">
            <section className="rounded-2xl border border-indigo-100 bg-white p-5">
              <h2 className="text-xl font-bold text-gray-900">コース基本情報</h2>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-gray-500">コース名</dt>
                  <dd className="text-gray-900">{course.title || '-'}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">カテゴリ</dt>
                  <dd className={course.category === '必修科目' ? 'font-medium text-red-700' : 'text-gray-900'}>
                    {course.category || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">レッスン数</dt>
                  <dd className="text-gray-900">{lessons.length}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">表示順序</dt>
                  <dd className="text-gray-900">{course.order_index || 0}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-gray-500">説明</dt>
                  <dd className="whitespace-pre-wrap text-gray-900">{course.description || '説明なし'}</dd>
                </div>
              </dl>
            </section>

            <section className="rounded-2xl border border-indigo-100 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-gray-900">レッスン一覧</h2>
                <Link
                  to={`/instructor/course-preview?course=${encodeURIComponent(courseId)}`}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  利用者画面確認
                </Link>
              </div>
              {lessons.length === 0 ? (
                <p className="mt-4 text-sm text-gray-600">レッスンはありません。</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full border-collapse text-sm">
                    <thead className="bg-indigo-50 text-left text-indigo-900">
                      <tr>
                        <th className="border-b border-indigo-100 px-4 py-3 font-semibold">レッスン名</th>
                        <th className="border-b border-indigo-100 px-4 py-3 font-semibold">説明</th>
                        <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">所要時間</th>
                        <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">課題</th>
                        <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">ファイル</th>
                        <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">表示順序</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lessons.map((lesson) => (
                        <tr key={lesson.id}>
                          <td className="border-b border-indigo-100 px-4 py-3 font-semibold text-gray-900">
                            {lesson.title || '名称未設定'}
                          </td>
                          <td className="max-w-xs border-b border-indigo-100 px-4 py-3 text-gray-700">
                            <span className="line-clamp-2">{lesson.description || '-'}</span>
                          </td>
                          <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 text-gray-700">
                            {lesson.duration || '-'}
                          </td>
                          <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 text-gray-700">
                            {lesson.has_assignment ? 'あり' : 'なし'}
                          </td>
                          <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 text-gray-700">
                            {lesson.has_file || lesson.s3_key ? 'あり' : 'なし'}
                          </td>
                          <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 text-gray-700">
                            {lesson.order_index || 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-indigo-100 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">受講者一覧</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    現在の組織（{localUser.satellite_name || 'この拠点'}）で、このコースを受講中の利用者です。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    新規追加
                  </button>
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={showDeletes}
                      onChange={(event) => setShowDeletes(event.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                    />
                    削除ボタンの表示
                  </label>
                </div>
              </div>

              {enrollments.length === 0 ? (
                <p className="mt-4 text-sm text-gray-600">受講者はいません。</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full border-collapse text-sm">
                    <thead className="bg-indigo-50 text-left text-indigo-900">
                      <tr>
                        <th className="border-b border-indigo-100 px-4 py-3 font-semibold">利用者名</th>
                        <th className="border-b border-indigo-100 px-4 py-3 font-semibold">ログインコード</th>
                        <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">進捗</th>
                        <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">割当日</th>
                        <th className="border-b border-indigo-100 px-4 py-3 font-semibold">割当者</th>
                        {showDeletes && (
                          <th className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 font-semibold">操作</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {enrollments.map((row) => {
                        const user = satelliteUsers.find((item) => String(item.id) === String(row.user_id));
                        return (
                          <tr key={`${row.user_id}-${row.course_id}-${row.id || row.assigned_at}`}>
                            <td className="border-b border-indigo-100 px-4 py-3 font-medium text-gray-900">
                              {row.user_name || user?.name || '-'}
                            </td>
                            <td className="border-b border-indigo-100 px-4 py-3 font-mono text-gray-700">
                              {user?.login_code || '-'}
                            </td>
                            <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 text-gray-700">
                              {row.progress_percentage == null ? '—' : `${Number(row.progress_percentage)}%`}
                            </td>
                            <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3 text-gray-700">
                              {formatDateTime(row.assigned_at)}
                            </td>
                            <td className="border-b border-indigo-100 px-4 py-3 text-gray-700">
                              {row.assigned_by_name || '-'}
                            </td>
                            {showDeletes && (
                              <td className="whitespace-nowrap border-b border-indigo-100 px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => removeUser(row)}
                                  disabled={removingUserId === String(row.user_id)}
                                  className="rounded-lg border border-red-200 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                                >
                                  {removingUserId === String(row.user_id) ? '削除中...' : '削除'}
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {addOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-2xl font-bold text-gray-900">受講者の新規追加</h2>
              <button
                type="button"
                onClick={() => !saving && setAddOpen(false)}
                className="text-2xl font-bold text-gray-500"
                aria-label="閉じる"
              >
                ×
              </button>
            </div>
            <p className="mb-4 text-sm text-gray-600">
              まだこのコースに入っていない、現在の組織の利用者から選びます。
            </p>
            <form className="space-y-4" onSubmit={addUsers}>
              <label className="block">
                <span className="sr-only">利用者を探す</span>
                <input
                  type="search"
                  value={addQuery}
                  onChange={(event) => setAddQuery(event.target.value)}
                  placeholder="名前、ログインコードで探す"
                  className="w-full rounded-lg border border-indigo-200 bg-white px-4 py-3 text-gray-900 outline-none focus:border-indigo-400"
                />
              </label>

              <div className="max-h-72 overflow-y-auto rounded-lg border border-gray-200">
                {candidateUsers.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-gray-500">追加できる利用者はいません。</p>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {candidateUsers.map((user) => {
                      const checked = selectedUserIds.includes(String(user.id));
                      return (
                        <li key={user.id}>
                          <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-indigo-50">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUser(user.id)}
                              className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                            />
                            <span className="min-w-0">
                              <span className="block font-medium text-gray-900">{user.name || '-'}</span>
                              <span className="block font-mono text-xs text-gray-500">{user.login_code || '-'}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {addMessage && <p className="text-sm text-red-700">{addMessage}</p>}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  disabled={saving}
                  className="flex-1 rounded-lg bg-gray-100 px-4 py-3 font-semibold text-gray-700 disabled:opacity-50"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={saving || selectedUserIds.length === 0}
                  className="flex-1 rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {saving ? '追加中...' : `${selectedUserIds.length || ''}人を追加`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default InstructorCourseDetailPage;
