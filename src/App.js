import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { AuthProvider } from './components/contexts/AuthContext';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import AdminDashboard from './pages/AdminDashboard';
import AdminCardDashboard from './pages/AdminCardDashboard';
import {
  AdminAdminsPage,
  AdminAiConversationDetailPage,
  AdminAiKitPage,
  AdminAiUsagePage,
  AdminSsoGuideRoute,
  AdminSsoPage,
} from './pages/AdminSectionPage';
import AdminCoursesPage from './pages/admin/AdminCoursesPage';
import AdminCourseDetailPage from './pages/admin/AdminCourseDetailPage';
import AdminLessonDetailPage from './pages/admin/AdminLessonDetailPage';
import AdminLessonsPage from './pages/admin/AdminLessonsPage';
import AdminCurriculumPathsPage from './pages/admin/AdminCurriculumPathsPage';
import AdminCurriculumPathDetailPage from './pages/admin/AdminCurriculumPathDetailPage';
import AdminOfficesPage from './pages/admin/AdminOfficesPage';
import AdminOfficeDetailPage from './pages/admin/AdminOfficeDetailPage';
import AdminCompaniesPage from './pages/admin/AdminCompaniesPage';
import AdminCompanySetupPage from './pages/admin/AdminCompanySetupPage';
import AdminInstructorsPage from './pages/admin/AdminInstructorsPage';
import AdminInstructorDetailPage from './pages/admin/AdminInstructorDetailPage';
import AdminSpecificationsPage from './pages/admin/AdminSpecificationsPage';
import InstructorDashboard from './pages/InstructorDashboard';
import TmpDashboard from './pages/TmpDashboard';
import InstructorCoursePreviewPage from './pages/InstructorCoursePreviewPage';
import StudentLogin from './pages/StudentLogin';
import StudentDashboard from './pages/StudentDashboard';
import StudentAccountPage from './pages/StudentAccountPage';
import StudentCurriculumPage from './pages/StudentCurriculumPage';
import StudentLearningPage from './pages/StudentLearningPage';
import AutoLoginPage from './pages/AutoLoginPage';
import SSOLoginPage from './pages/SSOLoginPage';
import SSODispatcherPage from './pages/SSODispatcherPage';
import { EnhancedLearningPageRefactored } from './components/learning';
import TestPage from './pages/TestPage';
import StudentSectionTestPage from './pages/StudentSectionTestPage';
import TestResultPage from './pages/TestResultPage';
import CertificatePage from './pages/CertificatePage';
import HomeSupportUserDetailPage from './pages/HomeSupportUserDetailPage';
import DailyRecordsPage from './pages/DailyRecordsPage';
import HomeSupportDailyRecordsPage from './pages/HomeSupportDailyRecordsPage';
import HomeSupportEvaluationsPage from './pages/HomeSupportEvaluationsPage';
import HomeSupportDashboard from './pages/HomeSupportDashboard_new';
import HomeSupportUsersInfoPage from './pages/HomeSupportUsersInfoPage';
import HomeSupportTodayPage from './pages/HomeSupportTodayPage';
import HomeSupportHistoryPage from './pages/HomeSupportHistoryPage';
import HomeSupportPhotoHistoryPage from './pages/HomeSupportPhotoHistoryPage';
import HomeSupportAttendancePage from './pages/HomeSupportAttendancePage';
import InstructorLocationPage from './pages/InstructorLocationPage';
import InstructorSettingsPage from './pages/InstructorSettingsPage';
import InstructorTempPasswordPage from './pages/InstructorTempPasswordPage';
import InstructorStudentsPage from './pages/InstructorStudentsPage';
import InstructorVoicePage from './pages/InstructorVoicePage';
import HomeSupportEvaluationRecordsPage from './pages/HomeSupportEvaluationRecordsPage';
import HomeSupportAchievementListPage from './pages/HomeSupportAchievementListPage';
import WeeklyEvaluationPage from './pages/WeeklyEvaluationPage';
import MonthlyEvaluationPage from './pages/MonthlyEvaluationPage';
import MonthlyEvaluationHistoryPage from './pages/MonthlyEvaluationHistoryPage';
import MonthlyAttendancePage from './pages/MonthlyAttendancePage';
import HomeSupportRecordsPage from './pages/HomeSupportRecordsPage';
import InstructorStudentDetail from './pages/InstructorStudentDetail';
import InstructorStudentLearningStatusPage from './pages/InstructorStudentLearningStatusPage';
import InstructorCoursesPage from './pages/InstructorCoursesPage';
import InstructorCourseDetailPage from './pages/InstructorCourseDetailPage';
import StudentColorModeSync from './components/student/StudentColorModeSync';
import './App.css';

// デバッグ用のテストコンポーネント
const TestComponent = () => (
  <div style={{ padding: '20px', backgroundColor: '#f0f0f0', minHeight: '100vh' }}>
    <h1>Test Component - App is working!</h1>
    <p>If you can see this, the React app is loading correctly.</p>
    <p>Current URL: {window.location.href}</p>
    <p>PUBLIC_URL: {process.env.PUBLIC_URL}</p>
    <p>NODE_ENV: {process.env.NODE_ENV}</p>
  </div>
);

const LessonEditRedirect = () => {
  const { courseId, lessonId } = useParams();
  return <Navigate to={`/admin/courses/${courseId}/lessons/${lessonId}`} replace />;
};

function App() {
  // 環境に応じてbasenameを設定
  // const basename = process.env.NODE_ENV === 'production' 
  //   ? process.env.PUBLIC_URL || '/'  // 本番環境ではプレフィックスなし
  //   : '/studysphere';  // 開発環境では/studysphereプレフィックス
  
  // 開発環境でも "/" を使用（localhost:3000/ でアクセスするため）
  const basename = process.env.PUBLIC_URL || '/';

  return (
    <Router 
      basename={basename}
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true
      }}
    >
      <StudentColorModeSync />
      <AuthProvider>
        <div className="App">
          <Routes>
            {/* デバッグ用テストルート */}
            <Route path="/test" element={<TestComponent />} />
            {/* ルートパス - 一般向け概要説明ページ（メインページ） */}
            <Route path="/" element={<HomePage />} />
            {/* 一般向け概要説明ページ（メインページ） */}
            <Route path="/homepage" element={<HomePage />} />
            {/* 管理者・指導員用ログインページ */}
            <Route path="/admin-instructor-login" element={<LoginPage />} />
            {/* 管理者用ダッシュボード */}
            <Route path="/admin/dashboard" element={<AdminCardDashboard />} />
            <Route path="/admin/old-dashboard" element={<AdminDashboard />} />
            <Route path="/admin/locations" element={<AdminOfficesPage />} />
            <Route path="/admin/locations/:officeId" element={<AdminOfficeDetailPage />} />
            <Route path="/admin/companies" element={<AdminCompaniesPage />} />
            <Route path="/admin/companies/new" element={<AdminCompanySetupPage />} />
            <Route path="/admin/companies/:companyId/setup" element={<AdminCompanySetupPage />} />
            <Route path="/admin/instructors" element={<AdminInstructorsPage />} />
            <Route path="/admin/instructors/:instructorId" element={<AdminInstructorDetailPage />} />
            <Route path="/admin/specifications" element={<AdminSpecificationsPage />} />
            <Route path="/admin/courses" element={<AdminCoursesPage />} />
            <Route path="/admin/courses/:courseId/lessons/:lessonId/edit" element={<LessonEditRedirect />} />
            <Route path="/admin/courses/:courseId/lessons/:lessonId" element={<AdminLessonDetailPage />} />
            <Route path="/admin/courses/:courseId" element={<AdminCourseDetailPage />} />
            <Route path="/admin/lessons" element={<AdminLessonsPage />} />
            <Route path="/admin/curriculum-paths/:pathId" element={<AdminCurriculumPathDetailPage />} />
            <Route path="/admin/curriculum-paths" element={<AdminCurriculumPathsPage />} />
            <Route path="/admin/admins" element={<AdminAdminsPage />} />
            <Route path="/admin/sso/guide" element={<AdminSsoGuideRoute />} />
            <Route path="/admin/sso" element={<AdminSsoPage />} />
            <Route path="/admin/ai-usage/conversations/:conversationId" element={<AdminAiConversationDetailPage />} />
            <Route path="/admin/ai-usage" element={<AdminAiUsagePage />} />
            <Route path="/admin/ai-kit" element={<AdminAiKitPage />} />
            {/* 指導員用ダッシュボード */}
            <Route path="/instructor/dashboard" element={<TmpDashboard />} />
            <Route path="/instructor/course-preview" element={<InstructorCoursePreviewPage />} />
            <Route path="/instructor/tmp_dashboard" element={<Navigate to="/instructor/dashboard" replace />} />
            {/* 従来の指導員ダッシュボード */}
            <Route path="/instructor/old-dashboard" element={<InstructorDashboard />} />
            <Route path="/instructor/location" element={<InstructorLocationPage />} />
            <Route path="/instructor/settings" element={<InstructorSettingsPage />} />
            <Route path="/instructor/temp-password" element={<InstructorTempPasswordPage />} />
            <Route path="/instructor/students/:studentId/learning" element={<InstructorStudentLearningStatusPage />} />
            <Route path="/instructor/students" element={<InstructorStudentsPage />} />
            <Route path="/instructor/courses/:courseId" element={<InstructorCourseDetailPage />} />
            <Route path="/instructor/courses" element={<InstructorCoursesPage />} />
            <Route path="/instructor/voice" element={<InstructorVoicePage />} />
            {/* 在宅支援専用ダッシュボード */}
            <Route path="/instructor/home-support" element={<HomeSupportDashboard />} />
            <Route path="/instructor/home-support/users" element={<HomeSupportUsersInfoPage />} />
            <Route path="/instructor/home-support/today" element={<HomeSupportTodayPage />} />
            <Route path="/instructor/home-support/history" element={<HomeSupportHistoryPage />} />
            <Route path="/instructor/home-support/photos" element={<HomeSupportPhotoHistoryPage />} />
            <Route path="/instructor/home-support/attendance" element={<HomeSupportAttendancePage />} />
            <Route path="/instructor/home-support/evaluations" element={<HomeSupportEvaluationRecordsPage />} />
            <Route path="/instructor/home-support/achievements/:userId" element={<HomeSupportAchievementListPage />} />
            {/* 互換性のため古いパスも残す */}
            <Route path="/teacher/dashboard" element={<TmpDashboard />} />
            {/* 利用者用ログイン（トークンベース） */}
            <Route path="/student/login/:token" element={<StudentLogin />} />
            {/* 利用者用ログイン（パラメータなし） */}
            <Route path="/student-login/" element={<StudentLogin />} />
            {/* 利用者用ログイン（シンプルパス） */}
            <Route path="/student/login" element={<StudentLogin />} />
            {/* 自動ログインページ（アプリからの自動ログイン用） */}
            <Route path="/auto-login/" element={<AutoLoginPage />} />
            {/* SSOログインページ（他のサイトからStudySphereへの自動ログイン用） */}
            <Route path="/sso-login" element={<SSOLoginPage />} />
            {/* SSOディスパッチャーページ（StudySphere経由で他システムへ遷移する用） */}
            <Route path="/sso-dispatch" element={<SSODispatcherPage />} />
            {/* 利用者用ダッシュボード */}
            <Route path="/student/dashboard" element={<StudentDashboard />} />
            <Route path="/student/old-dashboard" element={<StudentDashboard />} />
            <Route path="/student/account" element={<StudentAccountPage />} />
            <Route path="/student/curriculum/:courseId" element={<StudentCurriculumPage />} />
            <Route path="/student/enhanced-learning" element={<StudentLearningPage />} />
            <Route path="/student/old-enhanced-learning" element={<EnhancedLearningPageRefactored />} />
            {/* 学習効果テスト関連 */}
            <Route path="/student/test" element={<TestPage />} />
            <Route path="/student/section-test" element={<StudentSectionTestPage />} />
            <Route path="/student/lesson-test" element={<StudentSectionTestPage variant="lesson" />} />
            <Route path="/student/test-result" element={<TestResultPage />} />
            <Route path="/student/certificate" element={<CertificatePage />} />
            {/* 指導員用利用者詳細画面 */}
            <Route path="/instructor/student/:studentId" element={<HomeSupportUserDetailPage />} />
            {/* 指導員用利用者詳細画面（学習進捗・合否確認） */}
            <Route path="/instructor/student-detail/:studentId" element={<InstructorStudentDetail />} />
            {/* 在宅支援：日々の記録ページ */}
            <Route path="/instructor/student/:studentId/daily-records" element={<DailyRecordsPage />} />
            {/* 在宅支援管理：日々の記録管理 */}
            <Route path="/instructor/daily-records" element={<HomeSupportDailyRecordsPage />} />
            {/* 在宅支援管理：達成度評価管理 */}
            <Route path="/instructor/evaluations" element={<HomeSupportEvaluationsPage />} />
            <Route path="/instructor/home-support-evaluations" element={<HomeSupportEvaluationsPage />} />
            {/* 在宅支援管理：週次評価作成 */}
            <Route path="/instructor/home-support/weekly-evaluation/:studentId" element={<WeeklyEvaluationPage />} />
            {/* 在宅支援管理：月次評価作成 */}
            <Route path="/instructor/home-support/monthly-evaluation/:studentId" element={<MonthlyEvaluationPage />} />
            {/* 在宅支援管理：月次達成度評価確認・履歴 */}
            <Route path="/instructor/home-support/monthly-evaluation-history/:userId" element={<MonthlyEvaluationHistoryPage />} />
            {/* 在宅支援管理：月次勤怠管理 */}
            <Route path="/instructor/home-support/monthly-attendance" element={<MonthlyAttendancePage />} />
            {/* 在宅支援管理：記録確認（日次＋週次統合表示） */}
            <Route path="/instructor/home-support/records/:userId" element={<HomeSupportRecordsPage />} />
            {/* 在宅支援管理：利用者詳細画面 */}
            <Route path="/instructor/student-detail/:studentId" element={<HomeSupportUserDetailPage />} />
          </Routes>
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App; 