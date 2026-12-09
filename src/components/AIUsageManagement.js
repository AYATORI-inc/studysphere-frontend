import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { apiGet } from '../utils/api';
import { convertJSTTimeToUTCISO, toJapanDateKey } from '../utils/dateUtils';

const FEATURE_OPTIONS = [
  { value: '', label: 'すべて' },
  { value: 'assist', label: '学習アシスタント' },
  { value: 'assist_summary', label: '回答要約' },
  { value: 'suggest_work', label: '日報・作業内容提案' },
  { value: 'suggest_support', label: '日報・支援内容提案' },
  { value: 'suggest_advice', label: '日報・アドバイス提案' },
  { value: 'weekly_eval', label: '週次評価' },
  { value: 'monthly_eval', label: '月次評価' },
  { value: 'test_feedback', label: 'テスト誤答フィードバック' },
  { value: 'test_generate', label: 'テスト生成' },
];

const SOURCE_OPTIONS = [
  { value: '', label: 'すべて' },
  { value: 'lesson_assist', label: 'レッスン受講AI' },
  { value: 'itpassport_term', label: 'ITパスポート用語' },
  { value: 'kids_consult', label: '子供向け学習相談' },
  { value: 'tech_basic_consult', label: '基本技術学習相談' },
];

const SOURCE_LABELS = Object.fromEntries(
  SOURCE_OPTIONS.filter((item) => item.value).map((item) => [item.value, item.label])
);

const inputClassName =
  'w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500';

const formatAiDateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const formatNumber = (value) => {
  const num = Number(value);
  if (Number.isNaN(num)) return '0';
  return num.toLocaleString('ja-JP');
};

const formatTokenCount = (value) => {
  const num = Number(value);
  if (Number.isNaN(num)) return '0k';
  return `${Math.round(num / 1000)}k`;
};

const japanLocalInputToUtcMysql = (value, { endOfMinute = false } = {}) => {
  if (!value) return '';
  const [datePart, timePart = '00:00'] = value.split('T');
  const hhmm = timePart.slice(0, 5);
  const seconds = endOfMinute ? '59' : '00';
  const parsed = new Date(`${datePart}T${hhmm}:${seconds}+09:00`);
  if (Number.isNaN(parsed.getTime())) {
    const iso = convertJSTTimeToUTCISO(datePart, hhmm);
    if (!iso) return '';
    return iso.slice(0, 19).replace('T', ' ');
  }
  return parsed.toISOString().slice(0, 19).replace('T', ' ');
};

const getSourceLabel = (source) => {
  if (!source || source === '(none)') return '（なし）';
  return SOURCE_LABELS[source] || source;
};

const getDefaultDateRangeFilters = () => {
  const now = new Date();
  const today = toJapanDateKey(now);
  const oneMonthAgo = new Date(now);
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
  const fromDate = toJapanDateKey(oneMonthAgo);
  return {
    from: fromDate ? `${fromDate}T00:00` : '',
    to: today ? `${today}T23:59` : '',
  };
};

const createDefaultUsageFilters = () => ({
  userId: '',
  feature: '',
  source: '',
  ...getDefaultDateRangeFilters(),
});

const createDefaultConversationFilters = () => ({
  userId: '',
  lessonId: '',
  source: '',
  ...getDefaultDateRangeFilters(),
});

const FilterActions = ({ onApply, onReset }) => (
  <div className="flex gap-2 mt-4">
    <button
      type="button"
      onClick={onApply}
      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
    >
      フィルタ適用
    </button>
    <button
      type="button"
      onClick={onReset}
      className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition-colors"
    >
      リセット
    </button>
  </div>
);

const UsageSummaryPanel = () => {
  const [filters, setFilters] = useState(() => createDefaultUsageFilters());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState(null);
  const [byUser, setByUser] = useState([]);
  const [bySource, setBySource] = useState([]);

  const fetchUsage = async (nextFilters = filters) => {
    try {
      setLoading(true);
      setError('');

      const params = new URLSearchParams();
      if (nextFilters.userId) params.append('userId', nextFilters.userId.trim());
      if (nextFilters.feature) params.append('feature', nextFilters.feature);
      if (nextFilters.source) params.append('source', nextFilters.source);
      const from = japanLocalInputToUtcMysql(nextFilters.from);
      const to = japanLocalInputToUtcMysql(nextFilters.to, { endOfMinute: true });
      if (from) params.append('from', from);
      if (to) params.append('to', to);

      const query = params.toString();
      const response = await apiGet(`/api/ai/admin/usage${query ? `?${query}` : ''}`);
      if (!response.success || !response.data) {
        setError(response.message || '利用状況の取得に失敗しました');
        setTotals(null);
        setByUser([]);
        setBySource([]);
        return;
      }

      setTotals(response.data.totals || null);
      setByUser(Array.isArray(response.data.byUser) ? response.data.byUser : []);
      setBySource(Array.isArray(response.data.bySource) ? response.data.bySource : []);
    } catch (err) {
      console.error('AI利用状況取得エラー:', err);
      setError(err.message || '利用状況の取得に失敗しました');
      setTotals(null);
      setByUser([]);
      setBySource([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsage(createDefaultUsageFilters());
  }, []);

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-4 rounded-lg shadow-md border border-gray-200">
        <h3 className="text-lg font-semibold mb-4">フィルタ</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">利用者ID</label>
            <input
              type="text"
              value={filters.userId}
              onChange={(e) => handleFilterChange('userId', e.target.value)}
              className={inputClassName}
              placeholder="例: 123"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">機能</label>
            <select
              value={filters.feature}
              onChange={(e) => handleFilterChange('feature', e.target.value)}
              className={inputClassName}
            >
              {FEATURE_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">画面</label>
            <select
              value={filters.source}
              onChange={(e) => handleFilterChange('source', e.target.value)}
              className={inputClassName}
            >
              {SOURCE_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">開始（日本時間）</label>
            <input
              type="datetime-local"
              value={filters.from}
              onChange={(e) => handleFilterChange('from', e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">終了（日本時間）</label>
            <input
              type="datetime-local"
              value={filters.to}
              onChange={(e) => handleFilterChange('to', e.target.value)}
              className={inputClassName}
            />
          </div>
        </div>
        <FilterActions
          onApply={() => fetchUsage(filters)}
          onReset={() => {
            const defaults = createDefaultUsageFilters();
            setFilters(defaults);
            fetchUsage(defaults);
          }}
        />
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">{error}</div>
      )}

      {loading ? (
        <div className="text-center py-8">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <p className="mt-2 text-gray-600">読み込み中...</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            {[
              { label: '呼び出し回数', value: totals?.call_count, format: formatNumber },
              { label: '成功回数', value: totals?.success_count, format: formatNumber },
              { label: '入力トークン', value: totals?.prompt_tokens, format: formatTokenCount },
              { label: '出力トークン', value: totals?.completion_tokens, format: formatTokenCount },
              { label: '合計トークン', value: totals?.total_tokens, format: formatTokenCount },
            ].map((card) => (
              <div key={card.label} className="bg-white rounded-lg shadow-md border border-gray-200 p-4">
                <div className="text-sm text-gray-500">{card.label}</div>
                <div className="mt-2 text-2xl font-bold text-gray-900">{card.format(card.value)}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-200">
                <h3 className="text-lg font-semibold text-gray-800">利用者別</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">利用者</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">回数</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">成功</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">トークン</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {byUser.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="px-4 py-6 text-center text-gray-500">
                          データがありません
                        </td>
                      </tr>
                    ) : (
                      byUser.map((row) => (
                        <tr key={row.user_id}>
                          <td className="px-4 py-3 text-sm text-gray-900">
                            <div>{row.user_name || '-'}</div>
                            <div className="text-xs text-gray-500">
                              ID: {row.user_id}
                              {row.login_code ? ` / ${row.login_code}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-sm text-right text-gray-900">{formatNumber(row.call_count)}</td>
                          <td className="px-4 py-3 text-sm text-right text-gray-900">{formatNumber(row.success_count)}</td>
                          <td className="px-4 py-3 text-sm text-right text-gray-900">{formatTokenCount(row.total_tokens)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-200">
                <h3 className="text-lg font-semibold text-gray-800">画面別</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">画面</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">回数</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">トークン</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {bySource.length === 0 ? (
                      <tr>
                        <td colSpan="3" className="px-4 py-6 text-center text-gray-500">
                          データがありません
                        </td>
                      </tr>
                    ) : (
                      bySource.map((row) => (
                        <tr key={row.source || '(none)'}>
                          <td className="px-4 py-3 text-sm text-gray-900">{getSourceLabel(row.source)}</td>
                          <td className="px-4 py-3 text-sm text-right text-gray-900">{formatNumber(row.call_count)}</td>
                          <td className="px-4 py-3 text-sm text-right text-gray-900">{formatTokenCount(row.total_tokens)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

const ConversationListPanel = () => {
  const navigate = useNavigate();
  const [filters, setFilters] = useState(() => createDefaultConversationFilters());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    perPage: 20,
    total: 0,
    totalPages: 1,
  });

  const fetchConversations = async (page = 1, nextFilters = filters) => {
    try {
      setLoading(true);
      setError('');

      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('per_page', String(pagination.perPage));
      if (nextFilters.userId) params.append('userId', nextFilters.userId.trim());
      if (nextFilters.lessonId) params.append('lessonId', nextFilters.lessonId.trim());
      if (nextFilters.source) params.append('source', nextFilters.source);
      const from = japanLocalInputToUtcMysql(nextFilters.from);
      const to = japanLocalInputToUtcMysql(nextFilters.to, { endOfMinute: true });
      if (from) params.append('from', from);
      if (to) params.append('to', to);

      const response = await apiGet(`/api/ai/admin/conversations?${params.toString()}`);
      if (!response.success || !response.data) {
        setError(response.message || '会話一覧の取得に失敗しました');
        setConversations([]);
        return;
      }

      const rows = Array.isArray(response.data.conversations) ? response.data.conversations : [];
      const total = Number(response.data.total) || 0;
      const perPage = Number(response.data.per_page) || pagination.perPage;
      const currentPage = Number(response.data.page) || page;

      setConversations(rows);
      setPagination({
        page: currentPage,
        perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / perPage)),
      });
    } catch (err) {
      console.error('AI会話一覧取得エラー:', err);
      setError(err.message || '会話一覧の取得に失敗しました');
      setConversations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConversations(1, createDefaultConversationFilters());
  }, []);

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-4 rounded-lg shadow-md border border-gray-200">
        <h3 className="text-lg font-semibold mb-4">フィルタ</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">利用者ID</label>
            <input
              type="text"
              value={filters.userId}
              onChange={(e) => handleFilterChange('userId', e.target.value)}
              className={inputClassName}
              placeholder="例: 123"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">レッスンID</label>
            <input
              type="text"
              value={filters.lessonId}
              onChange={(e) => handleFilterChange('lessonId', e.target.value)}
              className={inputClassName}
              placeholder="例: 10"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">画面</label>
            <select
              value={filters.source}
              onChange={(e) => handleFilterChange('source', e.target.value)}
              className={inputClassName}
            >
              {SOURCE_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">開始（日本時間）</label>
            <input
              type="datetime-local"
              value={filters.from}
              onChange={(e) => handleFilterChange('from', e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">終了（日本時間）</label>
            <input
              type="datetime-local"
              value={filters.to}
              onChange={(e) => handleFilterChange('to', e.target.value)}
              className={inputClassName}
            />
          </div>
        </div>
        <FilterActions
          onApply={() => fetchConversations(1, filters)}
          onReset={() => {
            const defaults = createDefaultConversationFilters();
            setFilters(defaults);
            fetchConversations(1, defaults);
          }}
        />
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">{error}</div>
      )}

      {loading ? (
        <div className="text-center py-8">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <p className="mt-2 text-gray-600">読み込み中...</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">最終発言</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">利用者</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">画面</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">レッスン</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">発言数</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">トークン</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {conversations.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="px-4 py-6 text-center text-gray-500">
                      会話がありません
                    </td>
                  </tr>
                ) : (
                  conversations.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm text-gray-900 whitespace-nowrap">
                        {formatAiDateTime(row.last_message_at)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        <div>{row.user_name || '-'}</div>
                        <div className="text-xs text-gray-500">
                          ID: {row.user_id}
                          {row.login_code ? ` / ${row.login_code}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{getSourceLabel(row.source)}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {row.lesson_title || (row.lesson_id ? `ID: ${row.lesson_id}` : '-')}
                      </td>
                      <td className="px-4 py-3 text-sm text-right text-gray-900">{formatNumber(row.message_count)}</td>
                      <td className="px-4 py-3 text-sm text-right text-gray-900">{formatTokenCount(row.total_tokens)}</td>
                      <td className="px-4 py-3 text-sm">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/ai-usage/conversations/${row.id}`)}
                          className="text-blue-600 hover:text-blue-800 underline underline-offset-2"
                        >
                          内容を見る
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {pagination.total > 0 && (
            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200">
              <div className="flex justify-between items-center">
                <div className="text-sm text-gray-600">
                  全{formatNumber(pagination.total)}件中{' '}
                  {(pagination.page - 1) * pagination.perPage + 1} -{' '}
                  {Math.min(pagination.page * pagination.perPage, pagination.total)}件を表示
                </div>
                {pagination.totalPages > 1 && (
                  <div className="flex gap-2 items-center">
                    <button
                      type="button"
                      onClick={() => fetchConversations(pagination.page - 1)}
                      disabled={pagination.page === 1}
                      className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      前へ
                    </button>
                    <span className="px-4 py-2 text-gray-700">
                      {pagination.page} / {pagination.totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => fetchConversations(pagination.page + 1)}
                      disabled={pagination.page >= pagination.totalPages}
                      className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      次へ
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AIConversationDetail = () => {
  const { conversationId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);

  useEffect(() => {
    const fetchDetail = async () => {
      try {
        setLoading(true);
        setError('');
        const response = await apiGet(`/api/ai/admin/conversations/${conversationId}`);
        if (!response.success || !response.data) {
          setError(response.message || '会話詳細の取得に失敗しました');
          setConversation(null);
          setMessages([]);
          return;
        }
        setConversation(response.data.conversation || null);
        setMessages(Array.isArray(response.data.messages) ? response.data.messages : []);
      } catch (err) {
        console.error('AI会話詳細取得エラー:', err);
        setError(err.message || '会話詳細の取得に失敗しました');
        setConversation(null);
        setMessages([]);
      } finally {
        setLoading(false);
      }
    };

    fetchDetail();
  }, [conversationId]);

  if (loading) {
    return (
      <div className="text-center py-8">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        <p className="mt-2 text-gray-600">読み込み中...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">{error}</div>
        <Link
          to="/admin/ai-usage?tab=conversations"
          className="text-sm text-blue-600 underline underline-offset-2"
        >
          会話一覧に戻る
        </Link>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="space-y-4">
        <div className="text-gray-600">会話が見つかりません</div>
        <Link
          to="/admin/ai-usage?tab=conversations"
          className="text-sm text-blue-600 underline underline-offset-2"
        >
          会話一覧に戻る
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">会話詳細 #{conversation.id}</h2>
          <p className="mt-1 text-sm text-gray-600">質問と回答の本文を確認できます。</p>
        </div>
        <Link
          to="/admin/ai-usage?tab=conversations"
          className="self-start text-sm text-blue-600 underline underline-offset-2 hover:text-blue-800"
        >
          会話一覧に戻る
        </Link>
      </div>

      <div className="bg-white rounded-lg shadow-md border border-gray-200 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <div>
          <div className="text-gray-500">利用者</div>
          <div className="mt-1 text-gray-900">
            {conversation.user_name || '-'}
            <span className="ml-2 text-gray-500">
              ID: {conversation.user_id}
              {conversation.login_code ? ` / ${conversation.login_code}` : ''}
            </span>
          </div>
        </div>
        <div>
          <div className="text-gray-500">画面</div>
          <div className="mt-1 text-gray-900">{getSourceLabel(conversation.source)}</div>
        </div>
        <div>
          <div className="text-gray-500">レッスン</div>
          <div className="mt-1 text-gray-900">
            {conversation.lesson_title || (conversation.lesson_id ? `ID: ${conversation.lesson_id}` : '-')}
          </div>
        </div>
        <div>
          <div className="text-gray-500">教材文字数</div>
          <div className="mt-1 text-gray-900">{formatNumber(conversation.context_chars)}</div>
        </div>
        <div>
          <div className="text-gray-500">開始</div>
          <div className="mt-1 text-gray-900">{formatAiDateTime(conversation.started_at)}</div>
        </div>
        <div>
          <div className="text-gray-500">最終発言</div>
          <div className="mt-1 text-gray-900">{formatAiDateTime(conversation.last_message_at)}</div>
        </div>
      </div>

      <div className="space-y-4">
        {messages.length === 0 ? (
          <div className="bg-white rounded-lg shadow-md border border-gray-200 px-4 py-6 text-center text-gray-500">
            発言がありません
          </div>
        ) : (
          messages.map((message) => {
            const isUser = message.role === 'user';
            return (
              <div
                key={message.id}
                className={`rounded-lg border p-4 shadow-sm ${
                  isUser ? 'border-blue-100 bg-blue-50' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-1 text-xs font-semibold rounded-full ${
                        isUser ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {isUser ? '利用者' : 'アシスタント'}
                    </span>
                    {!isUser && message.summary ? (
                      <span className="text-xs text-gray-500">要約あり</span>
                    ) : null}
                  </div>
                  <div className="text-xs text-gray-500">{formatAiDateTime(message.created_at)}</div>
                </div>
                <div className="whitespace-pre-wrap text-sm leading-6 text-gray-900">
                  {message.content || '（本文なし）'}
                </div>
                {!isUser && message.summary ? (
                  <div className="mt-3 rounded-md bg-gray-50 border border-gray-200 px-3 py-2 text-sm text-gray-700">
                    <div className="text-xs font-medium text-gray-500 mb-1">要約</div>
                    <div className="whitespace-pre-wrap">{message.summary}</div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

const AIUsageManagement = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'conversations' ? 'conversations' : 'usage';

  const setActiveTab = (tab) => {
    if (tab === 'conversations') {
      setSearchParams({ tab: 'conversations' });
      return;
    }
    setSearchParams({});
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">AI利用ログ</h2>
        <p className="mt-1 text-sm text-gray-600">
          呼び出し回数・トークン数と、学習アシスタントの会話内容を確認します。
        </p>
      </div>

      <div className="border-b border-gray-200">
        <nav className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('usage')}
            className={`px-6 py-3 font-medium text-sm transition-colors ${
              activeTab === 'usage'
                ? 'border-b-2 border-blue-600 text-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            利用状況
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('conversations')}
            className={`px-6 py-3 font-medium text-sm transition-colors ${
              activeTab === 'conversations'
                ? 'border-b-2 border-blue-600 text-blue-600'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            会話ログ
          </button>
        </nav>
      </div>

      <div>
        {activeTab === 'usage' ? <UsageSummaryPanel /> : <ConversationListPanel />}
      </div>
    </div>
  );
};

export default AIUsageManagement;
