import { http, saveBlob } from '../../shared/api/httpClient';
export const rolesApi = {
 users:()=>http.get('/roles/users'),createUser:(body)=>http.post('/roles/users',body),
 developers:()=>http.get('/roles/developers'),
 projectDevelopers:(projectId)=>http.get(`/roles/projects/${projectId}/developers`),
 projectManagers:(projectId)=>http.get(`/roles/projects/${projectId}/managers`),
 assignManager:(projectId,userId)=>http.post(`/roles/projects/${projectId}/managers`,{userId}),
 assignDeveloper:(projectId,userId)=>http.post(`/roles/projects/${projectId}/developers`,{userId}),
 assignScreen:(screenId,userId)=>http.post(`/roles/screens/${screenId}/developers`,{userId}),
 expoBuilds:(id)=>http.get(`/expo/builds/${id}`),startExpoBuild:(id,environment)=>http.post(`/expo/builds/${id}/start`,{environment}),
 builds:()=>http.get('/roles/build-requests'),buildHistory:(id)=>http.get(`/roles/build-requests/${id}/history`),requestBuild:(body)=>http.post('/roles/build-requests',body),
 reviewBuild:(id,status)=>http.post(`/roles/build-requests/${id}/review`,{status}),
 build:async(id)=>{const file=await http.download(`/roles/build-requests/${id}/build`);saveBlob(file.blob,file.fileName);},
};
