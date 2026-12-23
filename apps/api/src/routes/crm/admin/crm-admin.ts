/**
 * CRM Admin Routes
 * 
 * Platform admin CRM endpoints for tenant management, global ticket/task queues,
 * and Requests Hub.
 * Auth: authenticateToken (mounted externally)
 */

import { Router, Request, Response } from 'express';
import CrmTenantService from '../../../services/CrmTenantService';
import CrmContactService from '../../../services/CrmContactService';
import CrmTicketService from '../../../services/CrmTicketService';
import CrmTicketMessageService from '../../../services/CrmTicketMessageService';
import CrmTaskService from '../../../services/CrmTaskService';
import CrmTaskMessageService from '../../../services/CrmTaskMessageService';
import CrmActivityService from '../../../services/CrmActivityService';
import CrmInquiryService from '../../../services/CrmInquiryService';
import CrmRequestReadService from '../../../services/CrmRequestReadService';
import CrmRequestHubService from '../../../services/CrmRequestHubService';
import CrmAlertService from '../../../services/CrmAlertService';
import CrmProjectService from '../../../services/CrmProjectService';
import { prisma } from '../../../prisma';
import { audit } from '../../../audit';
import { andVisibleLocationTenants } from '../../../utils/seed-tenant-visibility';
import { logger } from '../../../logger';
import { unifiedConfig } from '../../../config/unifiedConfig';

interface RequestItem {
  id: string;
  type: 'ticket' | 'task' | 'inquiry';
  tenant_id: string | null;
  tenant_name: string | null;
  title: string | null;
  status: string | null;
  priority: string | null;
  assigned_to: string | null;
  created_at: string | null;
  is_read: boolean;
}

const router = Router({ mergeParams: true });

const tenantService = CrmTenantService.getInstance();
const contactService = CrmContactService.getInstance();
const ticketService = CrmTicketService.getInstance();
const messageService = CrmTicketMessageService.getInstance();
const taskService = CrmTaskService.getInstance();
const taskMessageService = CrmTaskMessageService.getInstance();
const activityService = CrmActivityService.getInstance();
const inquiryService = CrmInquiryService.getInstance();
const requestReadService = CrmRequestReadService.getInstance();
const requestHubService = CrmRequestHubService.getInstance();
const alertService = CrmAlertService.getInstance();
const projectService = CrmProjectService.getInstance();

// ====================
// Dashboard Stats
// ====================

// GET /api/admin/crm/dashboard-stats
router.get('/dashboard-stats', async (req: Request, res: Response) => {
  try {
    const stats = await requestHubService.getDashboardStats();
    res.json({ success: true, data: stats });
  } catch (error) {
    logger.error('[CRM Admin] Error fetching dashboard stats:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to fetch dashboard stats' });
  }
});

// ====================
// Tenants (CRM context)
// ====================

// GET /api/admin/crm/tenants
router.get('/tenants', async (req: Request, res: Response) => {
  try {
    const result = await tenantService.listTenants({
      q: req.query.q as string,
      tier: req.query.tier as string,
      status: req.query.status as string,
      assignedTo: req.query.assignedTo as string,
      page: req.query.page ? parseInt(req.query.page as string) : 1,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 25,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error('[CRM Admin] Error listing tenants:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list tenants' });
  }
});

// GET /api/admin/crm/tenants/:tenantId
router.get('/tenants/:tenantId', async (req: Request, res: Response) => {
  try {
    const detail = await tenantService.getTenantDetail(req.params.tenantId);
    if (!detail) return res.status(404).json({ error: 'tenant_not_found' });
    res.json({ success: true, data: detail });
  } catch (error) {
    logger.error('[CRM Admin] Error fetching tenant detail:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to fetch tenant detail' });
  }
});

// GET /api/admin/crm/tenants/:tenantId/transactions
router.get('/tenants/:tenantId/transactions', async (req: Request, res: Response) => {
  try {
    const result = await tenantService.getTenantTransactions(
      req.params.tenantId,
      req.query.page ? parseInt(req.query.page as string) : 1,
      req.query.limit ? parseInt(req.query.limit as string) : 25,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error('[CRM Admin] Error fetching transactions:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to fetch transactions' });
  }
});

// ====================
// Contacts (admin can manage any tenant's contacts)
// ====================

// GET /api/admin/crm/tenants/:tenantId/contacts
router.get('/tenants/:tenantId/contacts', async (req: Request, res: Response) => {
  try {
    // Auto-sync contacts from orders before listing
    await contactService.syncFromOrders(req.params.tenantId);

    const contacts = await contactService.listByTenant(req.params.tenantId);
    res.json({ success: true, data: contacts });
  } catch (error) {
    logger.error('[CRM Admin] Error listing contacts:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list contacts' });
  }
});

// POST /api/admin/crm/tenants/:tenantId/contacts
router.post('/tenants/:tenantId/contacts', async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';

    const contact = await contactService.create({ tenant_id: tenantId, ...req.body });
    await audit({ tenantId, actor: actorId, action: 'create', payload: { entity_type: 'crm_contact', id: contact.id, ...req.body } });
    res.json({ success: true, data: contact });
  } catch (error) {
    logger.error('[CRM Admin] Error creating contact:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create contact' });
  }
});

// PUT /api/admin/crm/contacts/:contactId
router.put('/contacts/:contactId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const contact = await contactService.update(req.params.contactId, req.body);
    await audit({ tenantId: contact.tenant_id, actor: actorId, action: 'update', payload: { entity_type: 'crm_contact', id: contact.id } });
    res.json({ success: true, data: contact });
  } catch (error) {
    logger.error('[CRM Admin] Error updating contact:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update contact' });
  }
});

// DELETE /api/admin/crm/contacts/:contactId
router.delete('/contacts/:contactId', async (req: Request, res: Response) => {
  try {
    const contact = await contactService.getById(req.params.contactId);
    if (!contact) return res.status(404).json({ error: 'contact_not_found' });

    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    await contactService.delete(req.params.contactId);
    await audit({ tenantId: contact.tenant_id, actor: actorId, action: 'delete', payload: { entity_type: 'crm_contact', id: contact.id } });
    res.json({ success: true });
  } catch (error) {
    logger.error('[CRM Admin] Error deleting contact:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to delete contact' });
  }
});

// ====================
// Tickets (global + tenant-scoped)
// ====================

// GET /api/admin/crm/tickets/:ticketId
router.get('/tickets/:ticketId', async (req: Request, res: Response) => {
  try {
    const ticket = await ticketService.getById(req.params.ticketId);
    if (!ticket) return res.status(404).json({ error: 'ticket_not_found' });
    res.json({ success: true, data: ticket });
  } catch (error) {
    logger.error('[CRM Admin] Error fetching ticket:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to fetch ticket' });
  }
});

// GET /api/admin/crm/tickets (global queue)
router.get('/tickets', async (req: Request, res: Response) => {
  try {
    const tickets = await ticketService.listGlobal({
      assignedTo: req.query.assignedTo as string,
      status: req.query.status as string,
      priority: req.query.priority as string,
      category: req.query.category as string,
      projectId: req.query.projectId as string,
      activeOnly: req.query.activeOnly === 'true',
    });
    res.json({ success: true, data: tickets });
  } catch (error) {
    logger.error('[CRM Admin] Error listing global tickets:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list tickets' });
  }
});

// GET /api/admin/crm/tenants/:tenantId/tickets
router.get('/tenants/:tenantId/tickets', async (req: Request, res: Response) => {
  try {
    const tickets = await ticketService.listByTenant(req.params.tenantId, {
      status: req.query.status as string,
      priority: req.query.priority as string,
    });
    res.json({ success: true, data: tickets });
  } catch (error) {
    logger.error('[CRM Admin] Error listing tenant tickets:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list tickets' });
  }
});

// POST /api/admin/crm/tenants/:tenantId/tickets
router.post('/tenants/:tenantId/tickets', async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const ticket = await ticketService.create({ tenant_id: tenantId, ...req.body });
    await audit({ tenantId, actor: actorId, action: 'create', payload: { entity_type: 'crm_ticket', id: ticket.id, ...req.body } });

    // Auto-log ticket creation as activity
    await activityService.create({
      tenant_id: tenantId,
      ticket_id: ticket.id,
      actor_id: actorId,
      actor_type: 'platform',
      actor_name: actorName,
      activity_type: 'status_change',
      content: `Ticket created: ${req.body.title}`,
      is_internal: false,
    });

    res.json({ success: true, data: ticket });
  } catch (error) {
    logger.error('[CRM Admin] Error creating ticket:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create ticket' });
  }
});

// PUT /api/admin/crm/tickets/:ticketId
router.put('/tickets/:ticketId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const ticket = await ticketService.update(req.params.ticketId, req.body, actorId, actorName, 'platform');
    await audit({ tenantId: ticket.tenant_id || undefined, actor: actorId, action: 'update', payload: { entity_type: 'crm_ticket', id: ticket.id, ...req.body } });
    res.json({ success: true, data: ticket });
  } catch (error) {
    logger.error('[CRM Admin] Error updating ticket:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update ticket' });
  }
});

// GET /api/admin/crm/tickets/:ticketId/messages
router.get('/tickets/:ticketId/messages', async (req: Request, res: Response) => {
  try {
    // Admin can see internal notes
    const messages = await messageService.listByTicket(req.params.ticketId, true);
    res.json({ success: true, data: messages });
  } catch (error) {
    logger.error('[CRM Admin] Error listing ticket messages:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list messages' });
  }
});

// POST /api/admin/crm/tickets/:ticketId/messages
router.post('/tickets/:ticketId/messages', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const message = await messageService.create({
      ticket_id: req.params.ticketId,
      author_id: actorId,
      author_type: 'platform',
      author_name: actorName,
      content: req.body.content,
      content_blocks: req.body.content_blocks,
      is_internal: req.body.is_internal ?? true, // Admin notes default to internal
    });
    res.json({ success: true, data: message });
  } catch (error) {
    logger.error('[CRM Admin] Error creating ticket message:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create message' });
  }
});

// ====================
// Tasks (global + tenant-scoped)
// ====================

// GET /api/admin/crm/tasks (global task board)
router.get('/tasks', async (req: Request, res: Response) => {
  try {
    const tasks = await taskService.listGlobal({
      assignedTo: req.query.assignedTo as string,
      status: req.query.status as string,
      tenantId: req.query.tenantId as string,
      projectId: req.query.projectId as string,
      activeOnly: req.query.activeOnly === 'true',
    });
    res.json({ success: true, data: tasks });
  } catch (error) {
    logger.error('[CRM Admin] Error listing tasks:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list tasks' });
  }
});

// POST /api/admin/crm/tasks
router.post('/tasks', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const task = await taskService.create({ ...req.body, created_by: actorId });
    await audit({ tenantId: req.body.tenant_id || undefined, actor: actorId, action: 'create', payload: { entity_type: 'crm_task', id: task.id } });

    // Auto-log task creation as activity
    await activityService.create({
      tenant_id: req.body.tenant_id,
      project_id: req.body.project_id,
      task_id: task.id,
      actor_id: actorId,
      actor_type: 'platform',
      actor_name: actorName,
      activity_type: 'task_created',
      content: `Task created: ${req.body.title}`,
      is_internal: false,
    });

    res.json({ success: true, data: task });
  } catch (error) {
    logger.error('[CRM Admin] Error creating task:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create task' });
  }
});

// PUT /api/admin/crm/tasks/:taskId
router.put('/tasks/:taskId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const task = await taskService.update(req.params.taskId, req.body, actorId, actorName, 'platform');
    await audit({ tenantId: task.tenant_id || undefined, actor: actorId, action: 'update', payload: { entity_type: 'crm_task', id: task.id } });
    res.json({ success: true, data: task });
  } catch (error) {
    logger.error('[CRM Admin] Error updating task:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update task' });
  }
});

// GET /api/admin/crm/tasks/:taskId/messages
router.get('/tasks/:taskId/messages', async (req: Request, res: Response) => {
  try {
    const messages = await taskMessageService.listByTask(req.params.taskId, true);
    res.json({ success: true, data: messages });
  } catch (error) {
    logger.error('[CRM Admin] Error listing task messages:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list task messages' });
  }
});

// POST /api/admin/crm/tasks/:taskId/messages
router.post('/tasks/:taskId/messages', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const message = await taskMessageService.create({
      task_id: req.params.taskId,
      author_id: actorId,
      author_type: 'platform',
      author_name: actorName,
      content: req.body.content,
      content_blocks: req.body.content_blocks,
      is_internal: req.body.is_internal ?? true,
    });
    res.json({ success: true, data: message });
  } catch (error) {
    logger.error('[CRM Admin] Error creating task message:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create task message' });
  }
});

// PUT /api/admin/crm/tasks/:taskId/messages/:messageId
router.put('/tasks/:taskId/messages/:messageId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const message = await taskMessageService.update(req.params.messageId, { content_blocks: req.body.content_blocks });
    await audit({ tenantId: undefined, actor: actorId, action: 'update', payload: { entity_type: 'crm_task_message', id: message.id } });
    res.json({ success: true, data: message });
  } catch (error) {
    logger.error('[CRM Admin] Error updating task message:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update task message' });
  }
});

// DELETE /api/admin/crm/tasks/:taskId
router.delete('/tasks/:taskId', async (req: Request, res: Response) => {
  try {
    const task = await taskService.getById(req.params.taskId);
    if (!task) return res.status(404).json({ error: 'task_not_found' });

    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    await taskService.delete(req.params.taskId);
    await audit({ tenantId: task.tenant_id || undefined, actor: actorId, action: 'delete', payload: { entity_type: 'crm_task', id: task.id } });
    res.json({ success: true });
  } catch (error) {
    logger.error('[CRM Admin] Error deleting task:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to delete task' });
  }
});

// ====================
// Activities
// ====================

// GET /api/admin/crm/activities (global)
router.get('/activities', async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 20;
    const isInternal = req.query.isInternal === 'true' ? true : req.query.isInternal === 'false' ? false : undefined;
    const activities = await activityService.listGlobal({ limit, isInternal });
    res.json({ success: true, data: activities });
  } catch (error) {
    logger.error('[CRM Admin] Error listing global activities:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list activities' });
  }
});

// GET /api/admin/crm/tenants/:tenantId/activities
router.get('/tenants/:tenantId/activities', async (req: Request, res: Response) => {
  try {
    const activities = await activityService.listByTenant(req.params.tenantId, {
      type: req.query.type as string,
      ticketId: req.query.ticketId as string,
      limit: req.query.limit ? parseInt(req.query.limit as string) : undefined,
      isInternal: req.query.isInternal === 'true' ? true : req.query.isInternal === 'false' ? false : undefined,
    });
    res.json({ success: true, data: activities });
  } catch (error) {
    logger.error('[CRM Admin] Error listing activities:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list activities' });
  }
});

// POST /api/admin/crm/tenants/:tenantId/activities
router.post('/tenants/:tenantId/activities', async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const activity = await activityService.create({
      tenant_id: tenantId,
      actor_id: actorId,
      actor_type: 'platform',
      actor_name: actorName,
      ...req.body,
    });
    res.json({ success: true, data: activity });
  } catch (error) {
    logger.error('[CRM Admin] Error creating activity:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create activity' });
  }
});

// POST /api/admin/crm/tenants/:tenantId/email
// Operator free-form email to a tenant — the tenant-side counterpart of the
// seed announce email: no scripted packet, just to/subject/body. A live send
// lands as a `touch` row on the tenant's crm_activities ledger; `test: true`
// prefixes the subject and writes nothing.
router.post('/tenants/:tenantId/email', async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const { to, subject, body, test } = (req.body ?? {}) as {
      to?: string; subject?: string; body?: string; test?: boolean;
    };

    const email = typeof to === 'string' ? to.trim() : '';
    const emailSubject = typeof subject === 'string' ? subject.trim() : '';
    const emailBody = typeof body === 'string' ? body.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'validation_error', message: 'A valid recipient email is required' });
    }
    if (!emailSubject || emailSubject.length > 300) {
      return res.status(400).json({ error: 'validation_error', message: 'subject is required (max 300 chars)' });
    }
    if (!emailBody || emailBody.length > 20000) {
      return res.status(400).json({ error: 'validation_error', message: 'body is required (max 20000 chars)' });
    }

    const tenant = await prisma.tenants.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) return res.status(404).json({ error: 'tenant_not_found', message: 'Tenant not found' });

    const isTest = Boolean(test);
    const finalSubject = isTest && !emailSubject.startsWith('[TEST]')
      ? `[TEST] ${emailSubject}`
      : emailSubject;
    const escaped = emailBody
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const html = escaped
      .split(/\n{2,}/)
      .map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
      .join('\n');

    const { emailService } = await import('../../../services/email-service.js');
    await emailService.sendEmail({
      to: email,
      from: unifiedConfig.emailReplyTo,
      replyTo: unifiedConfig.emailReplyTo,
      subject: finalSubject,
      html,
      text: emailBody,
    });

    if (isTest) {
      return res.json({ success: true, data: { sent: true, test: true, to: email } });
    }

    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    await activityService.create({
      tenant_id: tenantId,
      actor_id: actorId,
      actor_type: 'platform',
      actor_name: actorName,
      activity_type: 'touch',
      content: `Email sent to ${email}: ${emailSubject}`,
      metadata: { channel: 'email', direction: 'outbound', to: email, subject: emailSubject },
      is_internal: true,
    });
    await audit({ tenantId, actor: actorId, action: 'send_email', payload: { entity_type: 'crm_activity', to: email, subject: emailSubject } });

    res.json({ success: true, data: { sent: true, to: email } });
  } catch (error) {
    logger.error('[CRM Admin] Error sending tenant email:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to send tenant email' });
  }
});

// ====================
// Inquiries
// ====================

// GET /api/admin/crm/inquiries (global)
router.get('/inquiries', async (req: Request, res: Response) => {
  try {
    const inquiries = await inquiryService.listGlobal({
      assignedTo: req.query.assignedTo as string,
      status: req.query.status as string,
    });
    res.json({ success: true, data: inquiries });
  } catch (error) {
    logger.error('[CRM Admin] Error listing inquiries:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list inquiries' });
  }
});

// GET /api/admin/crm/tenants/:tenantId/inquiries
router.get('/tenants/:tenantId/inquiries', async (req: Request, res: Response) => {
  try {
    const inquiries = await inquiryService.listByTenant(req.params.tenantId, {
      status: req.query.status as string,
      priority: req.query.priority as string,
    });
    res.json({ success: true, data: inquiries });
  } catch (error) {
    logger.error('[CRM Admin] Error listing tenant inquiries:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list inquiries' });
  }
});

// POST /api/admin/crm/tenants/:tenantId/inquiries
router.post('/tenants/:tenantId/inquiries', async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';

    const inquiry = await inquiryService.create({ tenant_id: tenantId, ...req.body });
    await audit({ tenantId, actor: actorId, action: 'create', payload: { entity_type: 'crm_inquiry', id: inquiry.id } });
    res.json({ success: true, data: inquiry });
  } catch (error) {
    logger.error('[CRM Admin] Error creating inquiry:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create inquiry' });
  }
});

// GET /api/admin/crm/inquiries/:inquiryId — single inquiry with full body.
// The admin detail view depends on this: without it operators can see that a
// tenant inquiry exists but never what it says.
router.get('/inquiries/:inquiryId', async (req: Request, res: Response) => {
  try {
    const inquiry = await inquiryService.getById(req.params.inquiryId);
    if (!inquiry) return res.status(404).json({ error: 'not_found', message: 'Inquiry not found' });
    res.json({ success: true, data: inquiry });
  } catch (error) {
    logger.error('[CRM Admin] Error fetching inquiry:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to fetch inquiry' });
  }
});

// PUT /api/admin/crm/inquiries/:inquiryId
router.put('/inquiries/:inquiryId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const inquiry = await inquiryService.update(req.params.inquiryId, req.body);
    await audit({ tenantId: inquiry.tenant_id, actor: actorId, action: 'update', payload: { entity_type: 'crm_inquiry', id: inquiry.id } });
    res.json({ success: true, data: inquiry });
  } catch (error) {
    logger.error('[CRM Admin] Error updating inquiry:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update inquiry' });
  }
});

// ====================
// Requests Hub (unified tickets + tasks + inquiries)
// ====================

// GET /api/admin/crm/requests
router.get('/requests', async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId || req.user?.user_id || 'unknown';
    const requestItems = await requestHubService.listRequests(userId, {
      type: req.query.type as any,
      status: req.query.status as string,
      priority: req.query.priority as string,
      assignedTo: req.query.assignedTo as string,
      tenantId: req.query.tenantId as string,
      unread: req.query.unread === 'true',
      activeOnly: req.query.activeOnly === 'true',
    });

    res.json({ success: true, data: requestItems });
  } catch (error) {
    logger.error('[CRM Admin] Error listing requests:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list requests' });
  }
});

// PATCH /api/admin/crm/requests/:requestId
router.patch('/requests/:requestId', async (req: Request, res: Response) => {
  try {
    const { type, ...data } = req.body;
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    let result: any;
    if (type === 'ticket') {
      result = await ticketService.update(req.params.requestId, data, actorId, actorName, 'platform');
    } else if (type === 'task') {
      result = await taskService.update(req.params.requestId, data, actorId, actorName, 'platform');
    } else if (type === 'inquiry') {
      result = await inquiryService.update(req.params.requestId, data);
    } else {
      return res.status(400).json({ error: 'invalid_type', message: 'Type must be ticket, task, or inquiry' });
    }

    res.json({ success: true, data: result });
  } catch (error) {
    logger.error('[CRM Admin] Error updating request:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update request' });
  }
});

// POST /api/admin/crm/requests/:requestId/read
router.post('/requests/:requestId/read', async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId || req.user?.user_id || 'unknown';
    const requestType = req.body.type || req.query.type as string;
    if (!requestType) return res.status(400).json({ error: 'type_required', message: 'Request type (ticket/task/inquiry) required' });

    await requestReadService.markRead(userId, req.params.requestId, requestType);
    res.json({ success: true });
  } catch (error) {
    logger.error('[CRM Admin] Error marking request read:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to mark request as read' });
  }
});

// POST /api/admin/crm/requests/read-all
router.post('/requests/read-all', async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId || req.user?.user_id || 'unknown';

    // Fetch all open items
    const [tickets, tasks, inquiries] = await Promise.all([
      ticketService.listGlobal({ status: 'open' }),
      taskService.listGlobal({ status: 'pending' }),
      inquiryService.listGlobal({ status: 'open' }),
    ]);

    const allRequests = [
      ...tickets.map((t: any) => ({ id: t.id, type: 'ticket' as const })),
      ...tasks.map((t: any) => ({ id: t.id, type: 'task' as const })),
      ...inquiries.map((i: any) => ({ id: i.id, type: 'inquiry' as const })),
    ];

    await requestReadService.markAllRead(userId, allRequests);
    res.json({ success: true, marked: allRequests.length });
  } catch (error) {
    logger.error('[CRM Admin] Error marking all requests read:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to mark all requests as read' });
  }
});

// ====================
// Alerts (admin creates alerts for tenants)
// ====================

// POST /api/admin/crm/alerts
router.post('/alerts', async (req: Request, res: Response) => {
  try {
    const { tenant_id, type, title, body, icon, metadata } = req.body;
    if (!tenant_id || !type || !title) {
      return res.status(400).json({ error: 'invalid_input', message: 'tenant_id, type, and title are required' });
    }

    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const alert = await alertService.create({ tenant_id, type, title, body, icon, metadata });
    await audit({ tenantId: tenant_id, actor: actorId, action: 'create', payload: { entity_type: 'crm_alert', id: alert.id, type, title } });
    res.json({ success: true, data: alert });
  } catch (error) {
    logger.error('[CRM Admin] Error creating alert:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create alert' });
  }
});

// POST /api/admin/crm/alerts/broadcast
// Send the same alert to multiple tenants (or all tenants when send_to_all is true)
router.post('/alerts/broadcast', async (req: Request, res: Response) => {
  try {
    const { tenant_ids, send_to_all, type, title, body, icon, metadata } = req.body;
    if (!type || !title) {
      return res.status(400).json({ error: 'invalid_input', message: 'type and title are required' });
    }

    let targetIds: string[] = [];

    if (send_to_all) {
      // Broadcast to members only — unclaimed seeds aren't members.
      const allTenants = await prisma.tenants.findMany({
        where: andVisibleLocationTenants({ subscription_status: { notIn: ['cancelled'] } }),
        select: { id: true },
      });
      targetIds = allTenants.map((t: { id: string }) => t.id);
    } else {
      if (!Array.isArray(tenant_ids) || tenant_ids.length === 0) {
        return res.status(400).json({ error: 'invalid_input', message: 'tenant_ids array or send_to_all is required' });
      }
      targetIds = tenant_ids;
    }

    if (targetIds.length === 0) {
      return res.status(400).json({ error: 'no_tenants', message: 'No tenants found to broadcast to' });
    }

    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const results = await Promise.all(
      targetIds.map(tid => alertService.create({ tenant_id: tid, type, title, body, icon, metadata }))
    );
    await audit({ tenantId: 'broadcast', actor: actorId, action: 'create', payload: { entity_type: 'crm_alert_broadcast', count: results.length, send_to_all: !!send_to_all, type, title } });
    res.json({ success: true, data: results, count: results.length });
  } catch (error) {
    logger.error('[CRM Admin] Error broadcasting alerts:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to broadcast alerts' });
  }
});

// PATCH /api/admin/crm/tickets/reorder
router.patch('/tickets/reorder', async (req: Request, res: Response) => {
  try {
    const { items } = req.body as { items: { id: string; sort_order: number }[] };
    if (!Array.isArray(items)) return res.status(400).json({ error: 'invalid_input', message: 'items array required' });
    await ticketService.reorder(items);
    res.json({ success: true });
  } catch (error) {
    logger.error('[CRM Admin] Error reordering tickets:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to reorder tickets' });
  }
});

// PATCH /api/admin/crm/tasks/reorder
router.patch('/tasks/reorder', async (req: Request, res: Response) => {
  try {
    const { items } = req.body as { items: { id: string; sort_order: number }[] };
    if (!Array.isArray(items)) return res.status(400).json({ error: 'invalid_input', message: 'items array required' });
    await taskService.reorder(items);
    res.json({ success: true });
  } catch (error) {
    logger.error('[CRM Admin] Error reordering tasks:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to reorder tasks' });
  }
});

// ====================
// Projects (internal cross-functional)
// ====================

// GET /api/admin/crm/projects
router.get('/projects', async (req: Request, res: Response) => {
  try {
    const projects = await projectService.list({
      status: req.query.status as string,
    });
    res.json({ success: true, data: projects });
  } catch (error) {
    logger.error('[CRM Admin] Error listing projects:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list projects' });
  }
});

// POST /api/admin/crm/projects
router.post('/projects', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'invalid_input', message: 'name is required' });

    const project = await projectService.create({ name, description, created_by: actorId });
    await audit({ tenantId: undefined, actor: actorId, action: 'create', payload: { entity_type: 'crm_project', id: project.id } });
    res.json({ success: true, data: project });
  } catch (error) {
    logger.error('[CRM Admin] Error creating project:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create project' });
  }
});

// GET /api/admin/crm/projects/:projectId
router.get('/projects/:projectId', async (req: Request, res: Response) => {
  try {
    const project = await projectService.getById(req.params.projectId);
    if (!project) return res.status(404).json({ error: 'project_not_found' });
    const stats = await projectService.getStats(req.params.projectId);
    res.json({ success: true, data: { ...project, stats } });
  } catch (error) {
    logger.error('[CRM Admin] Error fetching project:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to fetch project' });
  }
});

// PUT /api/admin/crm/projects/:projectId
router.put('/projects/:projectId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const { name, description, status } = req.body;
    const project = await projectService.update(req.params.projectId, { name, description, status });
    await audit({ tenantId: undefined, actor: actorId, action: 'update', payload: { entity_type: 'crm_project', id: project.id } });
    res.json({ success: true, data: project });
  } catch (error) {
    logger.error('[CRM Admin] Error updating project:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update project' });
  }
});

// DELETE /api/admin/crm/projects/:projectId
router.delete('/projects/:projectId', async (req: Request, res: Response) => {
  try {
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    await projectService.delete(req.params.projectId);
    await audit({ tenantId: undefined, actor: actorId, action: 'delete', payload: { entity_type: 'crm_project', id: req.params.projectId } });
    res.json({ success: true });
  } catch (error) {
    logger.error('[CRM Admin] Error deleting project:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to delete project' });
  }
});

// GET /api/admin/crm/projects/:projectId/tasks
router.get('/projects/:projectId/tasks', async (req: Request, res: Response) => {
  try {
    const tasks = await taskService.listByProject(req.params.projectId, {
      status: req.query.status as string,
      assignedTo: req.query.assignedTo as string,
    });
    res.json({ success: true, data: tasks });
  } catch (error) {
    logger.error('[CRM Admin] Error listing project tasks:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list project tasks' });
  }
});

// GET /api/admin/crm/projects/:projectId/tickets
router.get('/projects/:projectId/tickets', async (req: Request, res: Response) => {
  try {
    const tickets = await ticketService.listByProject(req.params.projectId, {
      status: req.query.status as string,
      priority: req.query.priority as string,
      assignedTo: req.query.assignedTo as string,
    });
    res.json({ success: true, data: tickets });
  } catch (error) {
    logger.error('[CRM Admin] Error listing project tickets:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list project tickets' });
  }
});

// POST /api/admin/crm/projects/:projectId/tickets
router.post('/projects/:projectId/tickets', async (req: Request, res: Response) => {
  try {
    const projectId = req.params.projectId;
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';
    const actorName = [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ') || req.user?.email || 'Platform Admin';

    const ticket = await ticketService.create({ project_id: projectId, ...req.body });
    await audit({ actor: actorId, action: 'create', payload: { entity_type: 'crm_ticket', id: ticket.id, project_id: projectId, ...req.body } });

    // Auto-log ticket creation as activity
    await activityService.create({
      project_id: projectId,
      ticket_id: ticket.id,
      actor_id: actorId,
      actor_type: 'platform',
      actor_name: actorName,
      activity_type: 'status_change',
      content: `Ticket created: ${req.body.title}`,
      is_internal: false,
    });

    res.json({ success: true, data: ticket });
  } catch (error) {
    logger.error('[CRM Admin] Error creating project ticket:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to create ticket' });
  }
});

// GET /api/admin/crm/projects/:projectId/activities
router.get('/projects/:projectId/activities', async (req: Request, res: Response) => {
  try {
    const activities = await activityService.listByProject(req.params.projectId, {
      type: req.query.type as string,
      taskId: req.query.taskId as string,
      ticketId: req.query.ticketId as string,
      isInternal: req.query.internal === 'false' ? false : undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : undefined,
    });
    res.json({ success: true, data: activities });
  } catch (error) {
    logger.error('[CRM Admin] Error listing project activities:', req.ctx, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to list project activities' });
  }
});

export default router;
