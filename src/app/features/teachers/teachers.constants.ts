export const TEACHER_ROLE_ID = 2;

/** Shown when `DELETE /api/user/{id}` answers 409: the teacher still has courses assigned. */
export const TEACHER_HAS_COURSES_MESSAGE =
  'No se puede eliminar el maestro porque tiene cursos asignados.';
