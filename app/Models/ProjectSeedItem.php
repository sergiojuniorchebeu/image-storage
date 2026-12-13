<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property int $project_seed_id
 * @property string $kind user | document
 * @property string|null $collection
 * @property string $item_id
 */
#[Fillable(['kind', 'collection', 'item_id'])]
class ProjectSeedItem extends Model {}
