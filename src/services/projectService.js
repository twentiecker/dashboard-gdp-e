import api from "@/services/api";

function projectsFromApi(project) {
  return {
    id: project.id,
    category: project.category,
    project: project.project,

    date: project.created_at,
    createdBy: project.creator.name,
    creatorId: project.creator.id,

    isMember: project.is_member,
    members:
      project.members?.map((member) => ({
        id: member.id,
        userId: member.user_id,
        name: member.name,
        email: member.email,
      })) ?? [],

    documents:
      project.documents?.map((doc) => ({
        id: doc.id,

        documentId: doc.document_id,
        document: doc.document,

        status: doc.status,

        date: doc.created_at,
        creatorId: doc.creator.id,

        filePath: doc.file_path,
      })) ?? [],
  };
}

// function projectDocumentFromApi(projectDocument) {
//   return {
//     id: doc.id,

//     documentId: doc.document_id,
//     document: doc.document,

//     status: doc.status,

//     date: doc.created_at,

//     filePath: doc.file_path,
//   };
// }

export const getProjects = async (category, scope = "browse") => {
  const response = await api.get("/api/v1/projects", {
    params: {
      category: category,
      scope,
    },
  });

  return response.data.map(projectsFromApi);
};

export const getProjectPdf = (id) => {
  return api.get(`/api/v1/projects/view/${encodeURIComponent(id)}`, {
    responseType: "blob",
    params: { v: 2 },
  });
};

// export const getProjectDocument = async (documentId) => {
//   const response = await api.get(`/api/v1/projects/document/${documentId}`);

//   return response.data;
// };

function appendDocuments(formData, documents) {
  for (const { document, file } of documents) {
    formData.append("titles", document);
    formData.append("files", file);
  }
}

export function createProject({ category, project, documents }, onUploadProgress) {
  const formData = new FormData();
  formData.append("category", category);
  formData.append("project", project);
  appendDocuments(formData, documents);
  return api.post("/api/v1/projects", formData, { onUploadProgress });
}

export function uploadProjectDocument(documents, projectId, onUploadProgress) {
  const formData = new FormData();
  appendDocuments(formData, documents);
  return api.post(`/api/v1/projects/${projectId}/documents`, formData, { onUploadProgress });
}

export function deleteProject(projectId, force = false) {
  return api.delete(`/api/v1/projects/${projectId}`, {
    params: {
      force,
    },
  });
}

export function deleteProjectDocument(projectId, documentId, force = false) {
  return api.delete(`/api/v1/projects/${projectId}/documents/${documentId}`, {
    params: {
      force,
    },
  });
}

export function updateProject(payload, projectId) {
  return api.patch(`/api/v1/projects/${projectId}`, payload);
}

export function setFinishDocument(documentId) {
  return api.patch(`/api/v1/projects/document/${documentId}/finish`);
}

export const searchProjectMemberCandidates = async (projectId, keyword) => {
  const response = await api.get(`/api/v1/projects/${encodeURIComponent(projectId)}/members/search`, {
    params: {
      q: keyword,
    },
  });

  return response.data;
};

export const addProjectMember = async (projectId, userId) => {
  const response = await api.post(`/api/v1/projects/${projectId}/members`, {
    user_id: userId,
  });

  return response.data;
};

export const deleteProjectMember = async (projectId, userId) => {
  const response = await api.delete(
    `/api/v1/projects/${projectId}/members/${userId}`,
  );

  return response.data;
};
