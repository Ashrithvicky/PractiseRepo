export interface PropertyView {
  id: string;
  organization_id: string;
  name: string;
  city: string | null;
}

export interface BedView {
  id: string;
  room_id: string;
  bed_number: string;
  status: 'vacant' | 'occupied' | 'maintenance';
}

export interface RoomView {
  id: string;
  property_id: string;
  room_number: string;
  floor: number;
  capacity: number;
  rent_per_bed: number;
  room_type: string;
  has_bathroom: boolean;
  created_at: string;
  beds: BedView[];
}

export interface NewRoom {
  roomNumber: string;
  floor: number;
  capacity: number;
  rentPerBed: number;
  roomType: string;
  hasBathroom: boolean;
}

export type NoticePriority = 'normal' | 'high' | 'urgent';

export interface NoticeView {
  id: string;
  property_id: string;
  title: string;
  message: string;
  priority: NoticePriority;
  created_at: string;
}

export interface NewNotice {
  title: string;
  message: string;
  priority: NoticePriority;
}

export interface ExpenseView {
  id: string;
  property_id: string;
  category: string;
  amount: number;
  date: string;
  note: string;
  created_at: string;
}

export interface NewExpense {
  category: string;
  amount: number;
  date: string;
  note: string;
}

export class DuplicateRoomNumber extends Error {
  constructor() {
    super('Room number already exists in this property');
    this.name = 'DuplicateRoomNumber';
  }
}

export interface BackendStorage {
  isReady(): Promise<boolean>;
  listProperties(subject: string): Promise<PropertyView[]>;
  findProperty(subject: string, propertyId: string): Promise<PropertyView | null>;
  listRooms(subject: string, propertyId: string): Promise<RoomView[] | null>;
  createRoom(subject: string, propertyId: string, room: NewRoom): Promise<string | null>;
  listNotices(subject: string, propertyId: string): Promise<NoticeView[] | null>;
  createNotice(subject: string, propertyId: string, notice: NewNotice): Promise<string | null>;
  listExpenses(subject: string, propertyId: string, period: string | null): Promise<ExpenseView[] | null>;
  createExpense(subject: string, propertyId: string, expense: NewExpense): Promise<string | null>;
  deleteExpense(subject: string, propertyId: string, expenseId: string): Promise<boolean>;
}
