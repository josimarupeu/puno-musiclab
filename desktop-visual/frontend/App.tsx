// Puno MusicLab · Autor: JYHH · 2026
import React from 'react';
import { MusicLabProvider, useMusicLab } from './store/useMusicLabStore';
import { DesktopShell } from './components/DesktopShell';
import { DashboardView } from './views/DashboardView';
import { InstrumentsView } from './views/InstrumentsView';
import { InstrumentDetailView } from './views/InstrumentDetailView';
import { CoursesView } from './views/CoursesView';
import { CourseDetailView } from './views/CourseDetailView';
import { CourseEditorView } from './views/CourseEditorView';
import { LessonEditorView } from './views/LessonEditorView';
import { ClassroomView } from './views/ClassroomView';
import { CultureView } from './views/CultureView';
import { StudentsView } from './views/StudentsView';
import { StudentDetailView } from './views/StudentDetailView';
import { AssessmentsView } from './views/AssessmentsView';
import { AiAssistantView } from './views/AiAssistantView';
import { MediaLibraryView } from './views/MediaLibraryView';
import { OfflineCenterView } from './views/OfflineCenterView';
import { AdminSettingsView } from './views/AdminSettingsView';
import { useCan } from './core/auth/session';
import { routeAllowed } from './core/auth/routes';
import { AccessDenied } from './components/auth/AuthScreens';

const ActiveRouteView: React.FC = () => {
  const { route } = useMusicLab();
  const can = useCan();
  // Etapa 3: ruta sin permiso → «Sin acceso» (los datos ya llegan filtrados por el proceso principal)
  if (!routeAllowed(route, can)) return <AccessDenied />;

  switch (route) {
    case 'dashboard':
      return <DashboardView />;
    case 'instruments':
      return <InstrumentsView />;
    case 'instrument-detail':
      return <InstrumentDetailView />;
    case 'courses':
      return <CoursesView />;
    case 'course-detail':
      return <CourseDetailView />;
    case 'course-editor':
      return <CourseEditorView />;
    case 'lessons':
      return <LessonEditorView />;
    case 'classroom':
      return <ClassroomView />;
    case 'culture':
      return <CultureView />;
    case 'students':
      return <StudentsView />;
    case 'student-detail':
      return <StudentDetailView />;
    case 'assessments':
      return <AssessmentsView />;
    case 'ai':
      return <AiAssistantView />;
    case 'media':
      return <MediaLibraryView />;
    case 'offline':
      return <OfflineCenterView />;
    case 'admin':
      return <AdminSettingsView mode="admin" />;
    case 'settings':
      return <AdminSettingsView mode="settings" />;
    default:
      return <DashboardView />;
  }
};

export function App() {
  return (
    <MusicLabProvider>
      <DesktopShell>
        <ActiveRouteView />
      </DesktopShell>
    </MusicLabProvider>
  );
}

export default App;
