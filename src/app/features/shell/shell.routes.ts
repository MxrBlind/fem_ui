import { Routes } from '@angular/router';

import { roleGuard } from '@core/auth/auth.guards';

export const SHELL_ROUTES: Routes = [
  {
    path: 'dashboard',
    canMatch: [roleGuard],
    data: { roles: ['admin', 'principal'] },
    loadComponent: () =>
      import('../dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'courses',
    canMatch: [roleGuard],
    data: { roles: ['admin', 'teacher'] },
    loadComponent: () => import('../courses/courses.component').then((m) => m.CoursesComponent),
  },
  {
    path: 'grades',
    canMatch: [roleGuard],
    data: { roles: ['student'] },
    loadComponent: () => import('../grades/grades.component').then((m) => m.GradesComponent),
  },
  {
    path: 'preinscripciones',
    canMatch: [roleGuard],
    data: { roles: ['student'] },
    loadComponent: () =>
      import('../self-enrollment/self-enrollment/self-enrollment.component').then(
        (m) => m.SelfEnrollmentComponent
      ),
  },
  {
    path: 'inscripciones',
    canMatch: [roleGuard],
    data: { roles: ['admin', 'teacher'] },
    loadComponent: () =>
      import('../enrollments/enrollment-list/enrollment-list.component').then(
        (m) => m.EnrollmentListComponent
      ),
  },
  {
    path: 'ciclo-actual',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../current-cycle/current-cycle-list/current-cycle-list.component').then(
        (m) => m.CurrentCycleListComponent
      ),
  },
  {
    path: 'ciclos',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../cycles/cycle-list/cycle-list.component').then((m) => m.CycleListComponent),
  },
  {
    path: 'teachers',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../teachers/teacher-list/teacher-list.component').then(
        (m) => m.TeacherListComponent
      ),
  },
  {
    path: 'teachers/:id',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../teachers/teacher-detail/teacher-detail.component').then(
        (m) => m.TeacherDetailComponent
      ),
  },
  {
    path: 'students',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../students/student-list/student-list.component').then(
        (m) => m.StudentListComponent
      ),
  },
  {
    path: 'students/:id',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../students/student-detail/student-detail.component').then(
        (m) => m.StudentDetailComponent
      ),
  },
  {
    path: 'reportes',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../reports/report-builder/report-builder.component').then(
        (m) => m.ReportBuilderComponent
      ),
  },
  {
    path: 'reportes/guardados',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../reports/saved-reports/saved-reports.component').then(
        (m) => m.SavedReportsComponent
      ),
  },
  {
    path: 'mi-perfil',
    loadComponent: () =>
      import('../profile/profile-edit/profile-edit.component').then(
        (m) => m.ProfileEditComponent
      ),
  },
  {
    path: 'subjects',
    canMatch: [roleGuard],
    data: { roles: ['admin'] },
    loadComponent: () =>
      import('../subjects/subject-list/subject-list.component').then(
        (m) => m.SubjectListComponent
      ),
  },
];
