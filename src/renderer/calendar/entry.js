import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import interactionPlugin from 'fullcalendar/interaction';
import timeGridPlugin from 'fullcalendar/timegrid';

window.NHFullCalendar = { Calendar, plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin] };