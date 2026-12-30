# API Documentation

This document provides an overview of the API endpoints available in this project, along with example requests and responses.

## Base Backend URL

All API requests are prefixed with the following base URL: https://api.brocktimetable.com

## Endpoints

### 1. Get List of All Course Names

**Endpoint:** `GET /api/getNameList`

**Description:** Retrieves a list of all course names and their durations being offered in a timetable session.

#### Request

- **Method:** `GET`
- **URL:** `/api/getNameList`
- **Headers:**
  - `timetableType: <timeTableType>`
  - `session: <session>`

#### Example Request

```
curl "https://api.brocktimetable.com/api/getNameList?timetableType=UG&session=FW"
```

#### Example Response

```json
[
  {
    "label": "COSC 1P02 D2",
    "courseCode": "COSC1P02",
    "duration": "2",
    "courseName": "Introduction to Computer Science"
  }
]
```

### 2. Get Course Data

**Endpoint:** `GET /api/getCourse`

**Description:** Retrieves course specific data.

#### Request

- **Method:** `GET`
- **URL:** `/api/getCourse`
- **Headers:**
- `courseCode: <courseCode>`
- `timetableType: <timeTableType>`
- `session: <session>`

#### Example Request

```
curl "https://api.brocktimetable.com/api/getCourse?courseCode=COSC1P02&timetableType=UG&session=FW"
```

#### Example Response

```
{
  "courseCode": "COSC1P02",
  "sections": [
    {
      "id": "3591101",
      "schedule": {
        "duration": "2",
        "days": "W F",
        "time": "1400-1530",
        "startDate": "1725422400",
        "endDate": "1733202000"
      },
      "type": "LEC",
      "sectionNumber": "1",
      "instructor": "Foxwell, Earl"
    }
  ],
  "labs": [
    {
      "id": "3591401",
      "schedule": {
        "duration": "2",
        "days": "W",
        "time": "1000-1200",
        "startDate": "1725422400",
        "endDate": "1733202000"
      },
      "type": "LAB",
      "sectionNumber": "1"
    }
  ],
  "tutorials": [
    {
      "id": "3591501",
      "schedule": {
        "duration": "2",
        "days": "W",
        "time": "1200-1300",
        "startDate": "1725422400",
        "endDate": "1733202000"
      },
      "type": "TUT",
      "sectionNumber": "1"
    }
  ],
  "seminars": []
}

```

### 3. Get Date of Data Update

**Endpoint:** `GET /api/dataAge`

**Description:** Retrieves a timestamp of when the data for the timetable & session was last updated.

#### Request

- **Method:** `GET`
- **URL:** `/api/dataAge`
- **Headers:**
  - `timetableType: <timeTableType>`
  - `session: <session>`

#### Example Request

```
curl "https://api.brocktimetable.com/api/dataAge?timetableType=UG&session=FW"
```

#### Example Response

```
{"dataAge":"9/13/2024, 10:27:00 AM"}
```

### 4. Get Timetable Freshness

`GET /api/dataFreshness?timetableType=UG&session=FW` returns the active
snapshot's collection start time as a UTC ISO 8601 timestamp.

```json
{ "refreshedAt": "2026-12-02T01:00:00.000Z" }
```

The API returns `{"refreshedAt":null}` when no collection timestamp is
available, including for legacy imports. The planner displays the date in
the `America/Toronto` time zone and can still load courses if the endpoint
is unavailable on an older backend.
