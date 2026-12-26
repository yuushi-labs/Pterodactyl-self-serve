<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('self_serve_plans', function (Blueprint $table): void {
            $table->increments('id');
            $table->string('name', 100);
            // Pterodactyl Panel v2 uses INT UNSIGNED primary keys on its own tables.
            $table->unsignedInteger('egg_id');
            $table->text('description')->nullable();
            $table->unsignedInteger('memory');
            $table->unsignedInteger('disk');
            $table->unsignedInteger('cpu');
            $table->unsignedInteger('swap')->default(0);
            $table->unsignedInteger('io')->default(500);
            // Initial egg environment variable values (env_variable => value).
            $table->json('environment')->nullable();
            $table->boolean('enabled')->default(true);
            $table->integer('sort_order')->default(0);
            $table->timestamps();

            $table->index(['enabled', 'sort_order']);
            $table->foreign('egg_id')->references('id')->on('eggs')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('self_serve_plans');
    }
};
