import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CreateCategoryDto,
  CreateProductDto,
  CreateVariantDto,
  CreateVariantPriceDto,
  UpdateProductDto
} from './catalog.dto';
import { CatalogService } from './catalog.service';
import { PricingService } from './pricing.service';

@ApiTags('catalog')
@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly pricing: PricingService
  ) {}

  @Get('categories')
  @RequirePermissions('catalog:view:all')
  @ApiOperation({ summary: 'Lister les catégories du catalogue' })
  listCategories() {
    return this.catalog.listCategories();
  }

  @Post('categories')
  @RequirePermissions('catalog:create:all')
  @ApiOperation({ summary: 'Créer une catégorie produit' })
  createCategory(
    @Body() dto: CreateCategoryDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.catalog.createCategory(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('products')
  @RequirePermissions('catalog:view:all')
  @ApiOperation({ summary: 'Rechercher les produits, variantes, tarifs autorisés et disponibilité indicative' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['active', 'archived'] })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  listProducts(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: 'active' | 'archived',
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ) {
    return this.catalog.listProducts(
      {
        search,
        categoryId,
        status,
        page: page ? Number(page) : undefined,
        pageSize: pageSize ? Number(pageSize) : undefined
      },
      actor
    );
  }

  @Post('products')
  @RequirePermissions('catalog:create:all')
  @ApiOperation({ summary: 'Créer un produit et sa variante par défaut stockable' })
  createProduct(
    @Body() dto: CreateProductDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.catalog.createProduct(dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch('products/:id')
  @RequirePermissions('catalog:update:all')
  @ApiOperation({ summary: 'Modifier les informations d’un produit' })
  updateProduct(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.catalog.updateProduct(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('products/:id/archive')
  @RequirePermissions('catalog:update:all')
  @ApiOperation({ summary: 'Archiver un produit sans suppression physique' })
  archiveProduct(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.catalog.archiveProduct(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('products/:id/variants')
  @RequirePermissions('catalog:create:all')
  @ApiOperation({ summary: 'Ajouter une variante stockable avec SKU unique' })
  addVariant(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateVariantDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.catalog.addVariant(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('variants/:variantId/prices')
  @RequirePermissions('catalog:manage_prices:all', 'catalog:manage_cost:all')
  @ApiOperation({ summary: 'Ajouter un tarif versionné (vente, promo ou coût) sans chevauchement' })
  addVariantPrice(
    @Param('variantId', new ParseUUIDPipe()) variantId: string,
    @Body() dto: CreateVariantPriceDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.pricing.addVariantPrice(variantId, dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('variants/:variantId/effective-price')
  @RequirePermissions('catalog:view:all')
  @ApiOperation({ summary: 'Résoudre le tarif serveur applicable à l’instant UTC courant' })
  getEffectivePrice(@Param('variantId', new ParseUUIDPipe()) variantId: string) {
    return this.pricing.resolveEffectivePrice(variantId);
  }
}
