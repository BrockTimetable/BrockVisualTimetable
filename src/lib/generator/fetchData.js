import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  "https://brocktimetable.connorbernard.com/api";

const fetchData = async (endpoint, params, signal) => {
  try {
    const response = await axios.get(`${API_BASE_URL}/${endpoint}`, {
      params,
      signal,
    });
    return response.data;
  } catch (error) {
    if (!signal?.aborted)
      console.error(`Error fetching data from ${endpoint}:`, error);
    throw error;
  }
};

export const getCourse = async (courseCode, timetableType, session, signal) => {
  return fetchData("getCourse", { courseCode, timetableType, session }, signal);
};

export const getNameList = (timetableType, session) => {
  return fetchData("getNameList", { timetableType, session });
};

export const getDataFreshness = async (timetableType, session, signal) => {
  const response = await axios.get(`${API_BASE_URL}/dataFreshness`, {
    params: { timetableType, session },
    signal,
    timeout: 5000,
  });
  return response.data;
};

export const submitFeedback = async (feedback) => {
  const response = await axios.post(`${API_BASE_URL}/feedback`, feedback);
  return response.data;
};
