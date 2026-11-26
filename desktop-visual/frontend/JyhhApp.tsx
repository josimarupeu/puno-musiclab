import React from 'react';
import { JyhhMusicLabProvider, jyhhUseMusicLab } from './store/JyhhUseMusicLabStore';
import { JyhhDesktopShell } from './components/JyhhDesktopShell';
import { JyhhDashboardView } from './views/JyhhDashboardView';
import { JyhhInstrumentsView } from './views/JyhhInstrumentsView';
import { JyhhInstrumentDetailView } from './views/JyhhInstrumentDetailView';
import { JyhhCoursesView } from './views/JyhhCoursesView';
import { JyhhCourseDetailView } from './views/JyhhCourseDetailView';
import { JyhhCourseEditorView } from './views/JyhhCourseEditorView';
import { JyhhLessonEditorView } from './views/JyhhLessonEditorView';
import { JyhhClassroomView } from './views/JyhhClassroomView';
import { JyhhCultureView } from './views/JyhhCultureView';
import { JyhhStudentsView } from './views/JyhhStudentsView';
import { JyhhStudentDetailView } from './views/JyhhStudentDetailView';
import { JyhhAssessmentsView } from './views/JyhhAssessmentsView';
import { JyhhAiAssistantView } from './views/JyhhAiAssistantView';
import { JyhhMediaLibraryView } from './views/JyhhMediaLibraryView';
import { JyhhOfflineCenterView } from './views/JyhhOfflineCenterView';
import { JyhhAdminSettingsView } from './views/JyhhAdminSettingsView';
import { jyhhUseCan } from './core/auth/JyhhSession';
import { jyhhRouteAllowed } from './core/auth/JyhhRoutes';
import { JyhhAccessDenied } from './components/auth/JyhhAuthScreens';

const JyhhActiveRouteView: React.FC = () => {
  const { route: jyhhRoute } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();
  if (!jyhhRouteAllowed(jyhhRoute, jyhhCan)) return <JyhhAccessDenied />;

  switch (jyhhRoute) {
    case 'dashboard':
      return <JyhhDashboardView />;
    case 'instruments':
      return <JyhhInstrumentsView />;
    case 'instrument-detail':
      return <JyhhInstrumentDetailView />;
    case 'courses':
      return <JyhhCoursesView />;
    case 'course-detail':
      return <JyhhCourseDetailView />;
    case 'course-editor':
      return <JyhhCourseEditorView />;
    case 'lessons':
      return <JyhhLessonEditorView />;
    case 'classroom':
      return <JyhhClassroomView />;
    case 'culture':
      return <JyhhCultureView />;
    case 'students':
      return <JyhhStudentsView />;
    case 'student-detail':
      return <JyhhStudentDetailView />;
    case 'assessments':
      return <JyhhAssessmentsView />;
    case 'ai':
      return <JyhhAiAssistantView />;
    case 'media':
      return <JyhhMediaLibraryView />;
    case 'offline':
      return <JyhhOfflineCenterView />;
    case 'admin':
      return <JyhhAdminSettingsView mode="admin" />;
    case 'settings':
      return <JyhhAdminSettingsView mode="settings" />;
    default:
      return <JyhhDashboardView />;
  }
};

export function JyhhApp() {
  return (
    <JyhhMusicLabProvider>
      <JyhhDesktopShell>
        <JyhhActiveRouteView />
      </JyhhDesktopShell>
    </JyhhMusicLabProvider>
  );
}

export default JyhhApp;
