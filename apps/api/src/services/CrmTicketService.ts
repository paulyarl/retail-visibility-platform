/**
 * CrmTicketService — CRUD + status transitions + assignment for crm_support_tickets
 */
import { BaseService } from './BaseService';
import { prisma, basePrisma } from '../prisma';
import { logger } from '../logger';
import { generateCrmTicketId, generateCrmActivityId, generateCustomerTenantRelationshipId } from '../lib/id-generator';
import { PLATFORM_SCOPE, PLATFORM_CRM_PROJECT_ID } from '../lib/platform-scope';

export class CrmTicketService extends BaseService {
  private static instance: CrmTicketService;

  private constructor() { super(); }

  static getInstance(): CrmTicketService {
    if (!CrmTicketService.instance) {
      CrmTicketService.instance = new CrmTicketService();
    }
    return CrmTicketService.instance;
  }

  /**
   * List tickets for a specific tenant
   */
  async listByTenant(tenantId: string, filters: { status?: string; priority?: string; assignedTo?: string; activeOnly?: boolean } = {}) {
    const where: any = { tenant_id: tenantId };
    if (filters.status) where.status = filters.status;
    else if (filters.activeOnly) where.status = { notIn: ['resolved', 'closed'] };
    if (filters.priority) where.priority = filters.priority;
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    return prisma.crm_support_tickets.findMany({ where, orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }] });
  }

  /**
   * Global ticket queue (all tenants)
   * Enriches with tenant_name and assigned_to_name
   */
  async listGlobal(filters: { assignedTo?: string; status?: string; priority?: string; category?: string; projectId?: string; activeOnly?: boolean } = {}) {
    const where: any = {};
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    if (filters.status) where.status = filters.status;
    else if (filters.activeOnly) where.status = { notIn: ['resolved', 'closed'] };
    if (filters.priority) where.priority = filters.priority;
    if (filters.category) where.category = filters.category;
    if (filters.projectId) where.project_id = filters.projectId;

    const tickets = await prisma.crm_support_tickets.findMany({
      where,
      include: { tenants: { select: { name: true } } },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }],
    });

    const assignedToIds = [...new Set(tickets.map(t => t.assigned_to).filter(Boolean))] as string[];
    let userNameMap: Record<string, string> = {};
    if (assignedToIds.length > 0) {
      const users = await prisma.users.findMany({
        where: { id: { in: assignedToIds } },
        select: { id: true, first_name: true, last_name: true, email: true },
      });
      userNameMap = Object.fromEntries(
        users.map(u => [u.id, [u.first_name, u.last_name].filter(Boolean).join(' ') || u.email])
      );
    }

    return tickets.map(t => ({
      ...t,
      tenant_name: t.tenants?.name ?? null,
      assigned_to_name: t.assigned_to ? (userNameMap[t.assigned_to] ?? null) : null,
    }));
  }

  /**
   * List tickets for a specific project
   */
  async listByProject(projectId: string, filters: { status?: string; priority?: string; assignedTo?: string } = {}) {
    const where: any = { project_id: projectId };
    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    return prisma.crm_support_tickets.findMany({ where, orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }] });
  }

  /**
   * List tickets for a specific customer (cross-tenant)
   */
  async listByCustomer(customerId: string, filters: { status?: string } = {}) {
    const where: any = { customer_id: customerId };
    if (filters.status) where.status = filters.status;
    return prisma.crm_support_tickets.findMany({ where, orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }] });
  }

  async getById(ticketId: string) {
    const ticket = await prisma.crm_support_tickets.findUnique({
      where: { id: ticketId },
      include: { tenants: { select: { name: true } } },
    });
    if (!ticket) return null;

    let assigned_to_name: string | null = null;
    if (ticket.assigned_to) {
      const user = await prisma.users.findUnique({
        where: { id: ticket.assigned_to },
        select: { first_name: true, last_name: true, email: true },
      });
      if (user) {
        assigned_to_name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;
      }
    }

    return {
      ...ticket,
      tenant_name: ticket.tenants?.name ?? null,
      assigned_to_name,
    };
  }

  /**
   * Create ticket (platform or tenant user)
   */
  async create(data: {
    tenant_id?: string;
    project_id?: string;
    contact_id?: string;
    customer_id?: string;
    title: string;
    description?: string;
    priority?: string;
    category?: string;
    assigned_to?: string;
    inquiry_id?: string;
    faq_id?: string;
    /** Not a column — the requestor's email for the platform-intake
     *  notification's Reply-To. Stripped before the ticket insert. */
    reply_to_email?: string;
  }) {
    if (!data.tenant_id && !data.project_id) {
      throw new Error('Either tenant_id or project_id is required');
    }
    const { reply_to_email, ...ticketData } = data;
    const idKey = ticketData.tenant_id || 'project';
    const ticket = await prisma.crm_support_tickets.create({ data: { id: generateCrmTicketId(idKey), ...ticketData } });

    // Platform-bound tickets also email the catch-all inbox — same path,
    // so the Requests-Hub alert and the email always arrive together.
    // Covers the intake project (lead-gen, owner submissions, claims) and
    // platform support tickets (tenant_id = 'platform', e.g. the personal
    // CRM "platform support" form). Fire-and-forget; a send failure must
    // never fail ticket creation.
    if (data.project_id === PLATFORM_CRM_PROJECT_ID || data.tenant_id === PLATFORM_SCOPE) {
      void import('./email/PlatformIntakeEmailService')
        .then((m) =>
          m.default.notifyIntakeTicket({
            ticketId: ticket.id,
            title: ticket.title,
            description: ticket.description,
            category: ticket.category,
            priority: ticket.priority,
            inquiryId: ticket.inquiry_id,
            replyTo: reply_to_email,
          })
        )
        .catch((err) => {
          logger.error('[CrmTicketService] Intake email notify failed (non-fatal)', undefined, {
            error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
            ticketId: ticket.id,
          });
        });
    }

    return ticket;
  }

  /**
   * Create ticket from customer (validates customer-tenant relationship)
   */
  async createFromCustomer(customerId: string, data: {
    tenant_id: string;
    title: string;
    description?: string;
    priority?: string;
    category?: string;
    faq_id?: string;
  }) {
    // Verify or create customer-tenant relationship
    // Customers who placed orders may not have an explicit relationship record yet
    let relationship = await prisma.customer_tenant_relationships.findUnique({
      where: {
        customer_id_tenant_id: {
          customer_id: customerId,
          tenant_id: data.tenant_id,
        },
      },
    });

    if (!relationship) {
      // Auto-create relationship — customer is explicitly reaching out to this tenant
      relationship = await prisma.customer_tenant_relationships.create({
        data: {
          id: generateCustomerTenantRelationshipId(data.tenant_id, customerId),
          customer_id: customerId,
          tenant_id: data.tenant_id,
        },
      });
    }

    return prisma.crm_support_tickets.create({
      data: {
        id: generateCrmTicketId(data.tenant_id),
        ...data,
        customer_id: customerId,
        status: 'open',
      },
    });
  }

  /**
   * Update ticket (status, assignment, priority)
   * Handles status transition side effects
   */
  async update(ticketId: string, data: {
    status?: string;
    priority?: string;
    category?: string;
    assigned_to?: string;
    inquiry_id?: string;
  }, actorId: string, actorName: string, actorType: string = 'platform') {
    const ticket = await prisma.crm_support_tickets.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new Error('Ticket not found');
    if (ticket.status === 'closed') throw new Error('Ticket is closed and cannot be modified');

    const updateData: any = { ...data, updated_at: new Date() };

    // Track first response for SLA
    if (data.status && data.status !== 'open' && !ticket.first_responded_at) {
      updateData.first_responded_at = new Date();
    }

    // Track resolution time
    if (data.status === 'resolved' && ticket.status !== 'resolved') {
      updateData.resolved_at = new Date();
    }

    const updated = await prisma.crm_support_tickets.update({
      where: { id: ticketId },
      data: updateData,
    });

    // Auto-log status change as activity
    if (data.status && data.status !== ticket.status) {
      const activityIdKey = ticket.tenant_id || 'project';
      await prisma.crm_activities.create({
        data: {
          id: generateCrmActivityId(activityIdKey),
          tenant_id: ticket.tenant_id,
          project_id: ticket.project_id,
          ticket_id: ticketId,
          actor_id: actorId,
          actor_type: actorType,
          actor_name: actorName,
          activity_type: 'status_change',
          content: `Ticket status changed from ${ticket.status} to ${data.status}`,
          metadata: { from: ticket.status, to: data.status },
          is_internal: false,
        },
      });
    }

    // Auto-log assignment change as activity
    if (data.assigned_to && data.assigned_to !== ticket.assigned_to) {
      const activityIdKey = ticket.tenant_id || 'project';
      await prisma.crm_activities.create({
        data: {
          id: generateCrmActivityId(activityIdKey),
          tenant_id: ticket.tenant_id,
          project_id: ticket.project_id,
          ticket_id: ticketId,
          actor_id: actorId,
          actor_type: actorType,
          actor_name: actorName,
          activity_type: 'status_change',
          content: `Ticket assigned to ${data.assigned_to}`,
          metadata: { from: ticket.assigned_to, to: data.assigned_to },
          is_internal: true,
        },
      });
    }

    return updated;
  }

  /**
   * Reorder tickets within a status column (Kanban drag-and-drop)
   * Accepts an array of { id, sort_order } pairs and batch-updates them
   */
  async reorder(items: { id: string; sort_order: number }[]) {
    // basePrisma (unwrapped) — the retry proxy returns plain Promises, which
    // the array form of $transaction rejects ("need to be Prisma Client
    // promises"). Same convention as organizations.ts.
    const ops = items.map(item =>
      basePrisma.crm_support_tickets.update({
        where: { id: item.id },
        data: { sort_order: item.sort_order },
      })
    );
    return basePrisma.$transaction(ops);
  }
}

export default CrmTicketService;
