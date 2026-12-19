import { buildConflictData } from "./utils/conflictUtils";
import {
  describeCourseMeetings,
  findTimetableConflicts,
} from "./utils/validateUtils";

const rowsPerChunk = 4096;

export function createPackedTimetables(groups) {
  const widestGroup = groups.reduce(
    (max, group) => Math.max(max, group.length),
    0,
  );
  const IndexArray =
    widestGroup <= 256
      ? Uint8Array
      : widestGroup <= 65536
        ? Uint16Array
        : Uint32Array;
  const data = {
    groups,
    chunks: [],
    length: 0,
    order: null,
    hasConflicts: false,
  };
  return {
    data,
    add(indices) {
      const row = data.length++;
      const chunk = Math.floor(row / rowsPerChunk);
      if (!data.chunks[chunk]) {
        data.chunks[chunk] = new IndexArray(rowsPerChunk * groups.length);
      }
      data.chunks[chunk].set(indices, (row % rowsPerChunk) * groups.length);
    },
    clear() {
      data.length = 0;
    },
    finish() {
      data.chunks.length = Math.ceil(data.length / rowsPerChunk);
      const lastChunkRows = data.length % rowsPerChunk;
      if (lastChunkRows) {
        const last = data.chunks.length - 1;
        data.chunks[last] = data.chunks[last].slice(
          0,
          lastChunkRows * groups.length,
        );
      }
      return data;
    },
  };
}

export function choiceIndices(data, index) {
  const row = data.order ? data.order[index] : index;
  const width = data.groups.length;
  const start = (row % rowsPerChunk) * width;
  return data.chunks[Math.floor(row / rowsPerChunk)].subarray(
    start,
    start + width,
  );
}

export function coursesAt(data, index) {
  const indices = choiceIndices(data, index);
  return data.groups.map((group, column) => group[indices[column]]);
}

export function timetableAt(data, index) {
  const courses = coursesAt(data, index);
  if (!data.hasConflicts) return { courses };
  const { conflictKeys } = buildConflictData(
    findTimetableConflicts(courses.flatMap(describeCourseMeetings)),
  );
  return { courses, hasConflicts: true, conflictKeys };
}

export function packedBuffers(data) {
  const buffers = data.chunks.map((chunk) => chunk.buffer);
  if (data.order) buffers.push(data.order.buffer);
  return buffers;
}
