import { AppData, AttendanceRecord, Subject, TimetableSlot } from '../types';
import { addDaysISO, parseLocalISO, todayISO } from '../utils/attendance';
import { createDefaultProfile } from '../utils/storage';

export function buildSampleData(): AppData {
  const today = todayISO();

  const subjects: Subject[] = [
    {
      id: 'sub_dsa',
      name: 'Data Structures & Algorithms',
      code: 'CS301',
      color: '#0D9488',
      targetPercent: 75,
      faculty: 'Dr. Ananya Rao',
      room: 'Block A · 204',
      credits: 4,
    },
    {
      id: 'sub_dbms',
      name: 'Database Management Systems',
      code: 'CS302',
      color: '#2563EB',
      targetPercent: 75,
      faculty: 'Prof. Vikram Menon',
      room: 'Block A · 301',
      credits: 4,
    },
    {
      id: 'sub_os',
      name: 'Operating Systems',
      code: 'CS303',
      color: '#7C3AED',
      targetPercent: 75,
      faculty: 'Dr. Priya Nair',
      room: 'Block B · 108',
      credits: 3,
    },
    {
      id: 'sub_cn',
      name: 'Computer Networks',
      code: 'CS304',
      color: '#D97706',
      targetPercent: 75,
      faculty: 'Prof. Karthik Shetty',
      room: 'Block B · 212',
      credits: 3,
    },
    {
      id: 'sub_lab',
      name: 'DBMS & Algorithms Lab',
      code: 'CS305L',
      color: '#E11D48',
      targetPercent: 80,
      faculty: 'Prof. Meera Iyer',
      room: 'Lab 2 · Floor 1',
      credits: 2,
    },
  ];

  const timetable: TimetableSlot[] = [
    // Monday
    { id: 'slot_mon_1', subjectId: 'sub_dsa', dayOfWeek: 1, startTime: '09:00', endTime: '10:00', type: 'lecture', room: 'A-204' },
    { id: 'slot_mon_2', subjectId: 'sub_dbms', dayOfWeek: 1, startTime: '10:15', endTime: '11:15', type: 'lecture', room: 'A-301' },
    { id: 'slot_mon_3', subjectId: 'sub_os', dayOfWeek: 1, startTime: '11:30', endTime: '12:30', type: 'lecture', room: 'B-108' },
    { id: 'slot_mon_4', subjectId: 'sub_lab', dayOfWeek: 1, startTime: '14:00', endTime: '16:00', type: 'lab', room: 'Lab 2' },
    // Tuesday
    { id: 'slot_tue_1', subjectId: 'sub_cn', dayOfWeek: 2, startTime: '09:00', endTime: '10:00', type: 'lecture', room: 'B-212' },
    { id: 'slot_tue_2', subjectId: 'sub_dsa', dayOfWeek: 2, startTime: '10:15', endTime: '11:15', type: 'tutorial', room: 'A-204' },
    { id: 'slot_tue_3', subjectId: 'sub_dbms', dayOfWeek: 2, startTime: '11:30', endTime: '12:30', type: 'lecture', room: 'A-301' },
    // Wednesday
    { id: 'slot_wed_1', subjectId: 'sub_os', dayOfWeek: 3, startTime: '09:00', endTime: '10:00', type: 'lecture', room: 'B-108' },
    { id: 'slot_wed_2', subjectId: 'sub_cn', dayOfWeek: 3, startTime: '10:15', endTime: '11:15', type: 'lecture', room: 'B-212' },
    { id: 'slot_wed_3', subjectId: 'sub_dsa', dayOfWeek: 3, startTime: '11:30', endTime: '12:30', type: 'lecture', room: 'A-204' },
    // Thursday
    { id: 'slot_thu_1', subjectId: 'sub_dbms', dayOfWeek: 4, startTime: '09:00', endTime: '10:00', type: 'lecture', room: 'A-301' },
    { id: 'slot_thu_2', subjectId: 'sub_os', dayOfWeek: 4, startTime: '10:15', endTime: '11:15', type: 'lecture', room: 'B-108' },
    { id: 'slot_thu_3', subjectId: 'sub_lab', dayOfWeek: 4, startTime: '14:00', endTime: '16:00', type: 'lab', room: 'Lab 2' },
    // Friday
    { id: 'slot_fri_1', subjectId: 'sub_dsa', dayOfWeek: 5, startTime: '09:00', endTime: '10:00', type: 'lecture', room: 'A-204' },
    { id: 'slot_fri_2', subjectId: 'sub_cn', dayOfWeek: 5, startTime: '10:15', endTime: '11:15', type: 'lecture', room: 'B-212' },
    { id: 'slot_fri_3', subjectId: 'sub_dbms', dayOfWeek: 5, startTime: '11:30', endTime: '12:30', type: 'tutorial', room: 'A-301' },
  ];

  // Seed realistic past 21 days of attendance with absences and reasons
  const records: Record<string, AttendanceRecord> = {};
  const absentReasons = [
    'Down with seasonal fever',
    'Overslept after late night coding',
    'Family function out of town',
    'Dental clinic appointment',
    'Traffic jam / bus delayed',
    'Preparing for upcoming hackathon',
  ];

  let idx = 0;
  for (let d = 21; d >= 1; d--) {
    const dateISO = addDaysISO(today, -d);
    const dow = parseLocalISO(dateISO).getDay();
    const daySlots = timetable.filter((s) => s.dayOfWeek === dow);
    for (const slot of daySlots) {
      idx++;
      const key = `${dateISO}__${slot.id}`;
      let status: AttendanceRecord['status'] = 'present';
      let reason: string | undefined;

      // Create realistic mix where CN is slightly at risk (<75%) and others are healthy
      if (slot.subjectId === 'sub_cn' && (idx % 3 === 0 || idx % 5 === 0)) {
        status = 'absent';
        reason = absentReasons[idx % absentReasons.length];
      } else if (slot.subjectId === 'sub_os' && idx % 6 === 0) {
        status = 'absent';
        reason = absentReasons[(idx + 2) % absentReasons.length];
      } else if (slot.subjectId === 'sub_dbms' && idx % 8 === 0) {
        status = 'absent';
        reason = 'Medical checkup';
      } else if (slot.subjectId === 'sub_lab' && idx % 11 === 0) {
        status = 'cancelled';
        reason = 'Lab maintenance';
      } else if (slot.subjectId === 'sub_dsa' && idx % 13 === 0) {
        status = 'excused';
        reason = 'Represented college at coding contest (OD)';
      }

      records[key] = {
        id: key,
        date: dateISO,
        slotId: slot.id,
        subjectId: slot.subjectId,
        startTime: slot.startTime,
        endTime: slot.endTime,
        type: slot.type,
        room: slot.room,
        status,
        reason,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  return {
    version: 1,
    profile: {
      ...createDefaultProfile(),
      studentName: 'Demo Student',
      institution: 'Institute of Technology',
      semester: 'Semester 5',
      rollNumber: 'CS24-042',
      semesterStart: addDaysISO(today, -30),
      semesterEnd: addDaysISO(today, 90),
    },
    subjects,
    timetable,
    extraClasses: [],
    records,
    holidays: [
      {
        id: 'hol_sample',
        name: 'Republic Day / National Holiday',
        startDate: addDaysISO(today, 25),
        endDate: addDaysISO(today, 25),
        kind: 'holiday',
      },
    ],
    attachmentMeta: null,
  };
}
