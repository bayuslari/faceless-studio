'use client';

import { createContext, useContext } from 'react';
import { useProject } from './useProject';

type ProjectContextValue = ReturnType<typeof useProject>;

const ProjectContext = createContext<ProjectContextValue | null>(null);

/**
 * Lives in the root layout (which never unmounts between `/` and `/editor`),
 * so navigating to the editor's own URL and back doesn't lose in-memory
 * project state the way rendering <Editor> conditionally on the same page did.
 */
export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const project = useProject();
  return <ProjectContext.Provider value={project}>{children}</ProjectContext.Provider>;
}

export function useProjectContext(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProjectContext must be used within a ProjectProvider');
  return ctx;
}
