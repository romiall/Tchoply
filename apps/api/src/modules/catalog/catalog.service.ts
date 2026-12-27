import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import type {
  CreateCategoryDto,
  CreateProductDto,
  CreateVariantDto,
  UpdateProductDto
} from './catalog.dto';
import { filterPricesForActor, selectEffectivePrice } from './pricing.service';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async listCategories() {
    return this.prisma.productCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });
  }

  async createCategory(dto: CreateCategoryDto, actor: AuthenticatedActor, correlationId: string) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.productCategory.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'CATEGORY_CODE_ALREADY_EXISTS',
        message: 'Une catégorie existe déjà avec ce code.'
      });
    }

    const category = await this.prisma.productCategory.create({
      data: {
        code,
        name: dto.name.trim(),
        parentId: dto.parentId ?? null,
        sortOrder: dto.sortOrder ?? 0,
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'catalog.category_created',
      entityType: 'product_category',
      entityId: category.id,
      afterState: { code: category.code, name: category.name },
      correlationId
    });
    return category;
  }

  async listProducts(
    params: { search?: string; categoryId?: string; status?: 'active' | 'archived'; page?: number; pageSize?: number },
    actor: AuthenticatedActor
  ) {
    const page = Math.max(params.page ?? 1, 1);
    const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 100);
    const search = params.search?.trim();

    const where: Prisma.ProductWhereInput = {
      ...(params.status ? { status: params.status } : {}),
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { reference: { contains: search, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: search, mode: 'insensitive' } } } }
            ]
          }
        : {})
    };

    const [total, items] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { name: 'asc' },
        include: {
          category: true,
          variants: {
            orderBy: [{ isDefault: 'desc' }, { sku: 'asc' }],
            include: {
              prices: true,
              stockBalances: true
            }
          }
        }
      })
    ]);

    const now = new Date();
    return {
      page,
      pageSize,
      total,
      items: items.map((product) => ({
        id: product.id,
        reference: product.reference,
        name: product.name,
        description: product.description,
        status: product.status,
        attributes: product.attributes,
        category: product.category
          ? { id: product.category.id, code: product.category.code, name: product.category.name }
          : null,
        variants: product.variants.map((variant) => {
          const visiblePrices = filterPricesForActor(variant.prices, actor.permissions);
          const effectivePrice = selectEffectivePrice(variant.prices, now);
          const physicalQty = variant.stockBalances.reduce(
            (sum, b) => sum + Number(b.physicalQty),
            0
          );
          const reservedQty = variant.stockBalances.reduce(
            (sum, b) => sum + Number(b.reservedQty),
            0
          );
          return {
            id: variant.id,
            sku: variant.sku,
            label: variant.label,
            isDefault: variant.isDefault,
            unitCode: variant.unitCode,
            isIndivisible: variant.isIndivisible,
            attributes: variant.attributes,
            lowStockThreshold:
              variant.lowStockThreshold !== null ? Number(variant.lowStockThreshold) : null,
            status: variant.status,
            effectivePrice,
            prices: visiblePrices.map((p) => ({
              id: p.id,
              priceType: p.priceType,
              amountMinor: p.amountMinor,
              currencyCode: p.currencyCode,
              currencyExponent: p.currencyExponent,
              validFrom: p.validFrom.toISOString(),
              validTo: p.validTo?.toISOString() ?? null
            })),
            indicativeStock: {
              physicalQty,
              reservedQty,
              availableQty: physicalQty - reservedQty
            }
          };
        })
      }))
    };
  }

  async createProduct(dto: CreateProductDto, actor: AuthenticatedActor, correlationId: string) {
    const reference = dto.reference.trim().toUpperCase();
    const defaultSku = (dto.defaultSku ?? reference).trim().toUpperCase();

    const [existingProduct, existingSku] = await Promise.all([
      this.prisma.product.findUnique({ where: { reference } }),
      this.prisma.productVariant.findUnique({ where: { sku: defaultSku } })
    ]);

    if (existingProduct) {
      throw new ConflictException({
        code: 'PRODUCT_REFERENCE_EXISTS',
        message: 'Un produit existe déjà avec cette référence interne.'
      });
    }
    if (existingSku) {
      throw new ConflictException({
        code: 'SKU_ALREADY_EXISTS',
        message: 'Ce SKU est déjà utilisé par une autre variante.'
      });
    }

    // DEC-016 : chaque produit simple reçoit automatiquement une variante par défaut stockable.
    const product = await this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          reference,
          name: dto.name.trim(),
          description: dto.description?.trim() ?? null,
          categoryId: dto.categoryId ?? null,
          attributes: (dto.attributes ?? {}) as Prisma.InputJsonValue,
          status: 'active',
          variants: {
            create: {
              sku: defaultSku,
              label: dto.name.trim(),
              isDefault: true,
              unitCode: dto.unitCode ?? 'unit',
              isIndivisible: dto.isIndivisible ?? true,
              attributes: (dto.attributes ?? {}) as Prisma.InputJsonValue,
              lowStockThreshold: dto.lowStockThreshold ?? null,
              status: 'active'
            }
          }
        },
        include: { variants: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'catalog.product_created',
          entityType: 'product',
          entityId: created.id,
          afterState: { reference: created.reference, name: created.name, defaultSku },
          correlationId
        },
        tx
      );
      return created;
    });

    return product;
  }

  async updateProduct(
    productId: string,
    dto: UpdateProductDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Produit introuvable.'
      });
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.attributes !== undefined
          ? { attributes: dto.attributes as Prisma.InputJsonValue }
          : {})
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'catalog.product_updated',
      entityType: 'product',
      entityId: productId,
      beforeState: { name: existing.name },
      afterState: { name: updated.name },
      correlationId
    });
    return updated;
  }

  async archiveProduct(productId: string, actor: AuthenticatedActor, correlationId: string) {
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Produit introuvable.'
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const prod = await tx.product.update({
        where: { id: productId },
        data: { status: 'archived' }
      });
      await tx.productVariant.updateMany({
        where: { productId },
        data: { status: 'archived' }
      });
      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'catalog.product_archived',
          entityType: 'product',
          entityId: productId,
          beforeState: { status: existing.status },
          afterState: { status: 'archived' },
          correlationId
        },
        tx
      );
      return prod;
    });

    return updated;
  }

  async addVariant(
    productId: string,
    dto: CreateVariantDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Produit introuvable.'
      });
    }
    if (product.status === 'archived') {
      throw new BadRequestException({
        code: 'PRODUCT_ARCHIVED',
        message: 'Impossible d’ajouter une variante à un produit archivé.'
      });
    }

    const sku = dto.sku.trim().toUpperCase();
    const existingSku = await this.prisma.productVariant.findUnique({ where: { sku } });
    if (existingSku) {
      throw new ConflictException({
        code: 'SKU_ALREADY_EXISTS',
        message: 'Ce SKU est déjà utilisé par une autre variante.'
      });
    }

    const variant = await this.prisma.productVariant.create({
      data: {
        productId,
        sku,
        label: dto.label.trim(),
        isDefault: false,
        unitCode: dto.unitCode ?? 'unit',
        isIndivisible: dto.isIndivisible ?? true,
        attributes: (dto.attributes ?? {}) as Prisma.InputJsonValue,
        lowStockThreshold: dto.lowStockThreshold ?? null,
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'catalog.variant_created',
      entityType: 'product_variant',
      entityId: variant.id,
      afterState: { productId, sku: variant.sku, label: variant.label },
      correlationId
    });
    return variant;
  }

  /**
   * Utilisé par le module Commandes (EP-06) : un produit ou une variante archivé(e)
   * ne peut pas être ajouté(e) ni confirmé(e) dans une nouvelle commande (Workflows §10.2).
   */
  async assertVariantOrderable(variantId: string): Promise<void> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: true }
    });
    if (!variant) {
      throw new NotFoundException({
        code: 'PRODUCT_VARIANT_NOT_FOUND',
        message: 'Variante produit introuvable.'
      });
    }
    if (variant.status !== 'active' || variant.product.status !== 'active') {
      throw new BadRequestException({
        code: 'PRODUCT_ARCHIVED_NOT_ORDERABLE',
        message: `Le produit ou la variante (${variant.sku}) est archivé et ne peut plus être commandé.`
      });
    }
  }
}
