import { runWorkerOperation } from "./workerOperations";

self.onmessage = ({ data: { operation, payload } }) => {
  try {
    const [result, transfer] = runWorkerOperation(operation, payload);
    self.postMessage({ result }, transfer);
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
