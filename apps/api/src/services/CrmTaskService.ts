/**
 * CrmTaskService — CRUD + status + assignment for crm_tasks
 */
import { BaseService } from './BaseService';
import { prisma, basePrisma } from '../prisma';
import { generateCrmTaskId, generateCrmActivityId } from '../lib/id-generator';

export class CrmTaskService extends BaseService {
  private static instance: CrmTaskService;

  private constructor() { super(); }

  static getInstance(): CrmTaskService {
    if (!CrmTaskService.instance) {
      CrmTaskService.instance = new CrmTaskService();
    }
    return CrmTaskService.instance;
  }

  /**
   * List tasks for a specific tenant
   */
  async listByTenant(tenantId: string, filters: { status?: string; assignedTo?: string; activeOnly?: boolean } = {}) {
    const where: any = { tenant_id: tenantId };
    if (filters.status) where.status = filters.status;
    else if (filters.activeOnly) where.status = { notIn: ['completed', 'cancelled'] };
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    return prisma.crm_tasks.findMany({ where, orderBy: [{ sort_order: 'asc' }, { due_date: 'asc' }] });
  }

  /**
   * Global task list (all tenants)
   */
  async listGlobal(filters: { assignedTo?: string; status?: string; tenantId?: string; projectId?: string; activeOnly?: boolean } = {}) {
    const where: any = {};
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    if (filters.status) where.status = filters.status;
    else if (filters.activeOnly) where.status = { notIn: ['completed', 'cancelled'] };
    if (filters.tenantId) where.tenant_id = filters.tenantId;
    if (filters.projectId) where.project_id = filters.projectId;
    return prisma.crm_tasks.findMany({ where, orderBy: [{ sort_order: 'asc' }, { due_date: 'asc' }] });
  }

  /**
   * List tasks for a specific project
   */
  async listByProject(projectId: string, filters: { status?: string; assignedTo?: string } = {}) {
    const where: any = { project_id: projectId };
    if (filters.status) where.status = filters.status;
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    return prisma.crm_tasks.findMany({ where, orderBy: [{ sort_order: 'asc' }, { due_date: 'asc' }] });
  }

  async getById(taskId: string) {
    const task = await prisma.crm_tasks.findUnique({
      where: { id: taskId },
      include: {
        tenants: { select: { name: true } },
        crm_projects: { select: { name: true } },
      },
    });
    if (!task) return null;

    let assigned_to_name: string | null = null;
    if (task.assigned_to) {
      const user = await prisma.users.findUnique({
        where: { id: task.assigned_to },
        select: { first_name: true, last_name: true, email: true },
      });
      if (user) {
        assigned_to_name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;
      }
    }

    return {
      ...task,
      tenant_name: task.tenants?.name ?? null,
      project_name: task.crm_projects?.name ?? null,
      assigned_to_name,
    };
  }

  async create(data: {
    tenant_id?: string;
    project_id?: string;
    contact_id?: string;
    title: string;
    description?: string;
    priority?: string;
    due_date?: Date;
    assigned_to?: string;
    created_by: string;
  }) {
    if (!data.tenant_id && !data.project_id) {
      throw new Error('Either tenant_id or project_id is required');
    }
    const createData: any = { ...data };
    if (createData.due_date && typeof createData.due_date === 'string') {
      createData.due_date = new Date(createData.due_date);
    }
    const idKey = data.tenant_id || 'project';
    return prisma.crm_tasks.create({ data: { id: generateCrmTaskId(idKey), ...createData } });
  }

  async update(taskId: string, data: {
    title?: string;
    description?: string;
    status?: string;
    priority?: string;
    due_date?: Date;
    assigned_to?: string | null;
    contact_id?: string;
  }, actorId: string, actorName: string, actorType: string = 'platform') {
    const task = await prisma.crm_tasks.findUnique({ where: { id: taskId } });
    if (!task) throw new Error('Task not found');

    const updateData: any = { ...data };

    // Normalize due_date to a Date object (frontend may send date-only strings)
    if (updateData.due_date && typeof updateData.due_date === 'string') {
      updateData.due_date = new Date(updateData.due_date);
    }

    // Track completion time
    if (data.status === 'completed' && task.status !== 'completed') {
      updateData.completed_at = new Date();
    }

    const updated = await prisma.crm_tasks.update({
      where: { id: taskId },
      data: updateData,
    });

    // Auto-log status change as activity
    if (data.status && data.status !== task.status) {
      const activityIdKey = task.tenant_id || 'project';
      await prisma.crm_activities.create({
        data: {
          id: generateCrmActivityId(activityIdKey),
          tenant_id: task.tenant_id,
          project_id: task.project_id,
          task_id: taskId,
          actor_id: actorId,
          actor_type: actorType,
          actor_name: actorName,
          activity_type: 'status_change',
          content: `Task "${task.title}" status changed from ${task.status} to ${data.status}`,
          metadata: { from: task.status, to: data.status },
          is_internal: false,
        },
      });
    }

    // Auto-log assignment change as activity
    if (data.assigned_to !== undefined && data.assigned_to !== task.assigned_to) {
      const fromName = task.assigned_to || 'Unassigned';
      const toName = data.assigned_to || 'Unassigned';
      const activityIdKey = task.tenant_id || 'project';
      await prisma.crm_activities.create({
        data: {
          id: generateCrmActivityId(activityIdKey),
          tenant_id: task.tenant_id,
          project_id: task.project_id,
          task_id: taskId,
          actor_id: actorId,
          actor_type: actorType,
          actor_name: actorName,
          activity_type: 'assignment_change',
          content: `Task "${task.title}" assignment changed from ${fromName} to ${toName}`,
          metadata: { from: task.assigned_to, to: data.assigned_to },
          is_internal: false,
        },
      });
    }

    return updated;
  }

  async delete(taskId: string) {
    return prisma.crm_tasks.delete({ where: { id: taskId } });
  }

  /**
   * Reorder tasks within a status column (Kanban drag-and-drop)
   * Accepts an array of { id, sort_order } pairs and batch-updates them
   */
  async reorder(items: { id: string; sort_order: number }[]) {
    // basePrisma (unwrapped) — the retry proxy returns plain Promises, which
    // the array form of $transaction rejects ("need to be Prisma Client
    // promises"). Same convention as organizations.ts.
    const ops = items.map(item =>
      basePrisma.crm_tasks.update({
        where: { id: item.id },
        data: { sort_order: item.sort_order },
      })
    );
    return basePrisma.$transaction(ops);
  }
}

export default CrmTaskService;
